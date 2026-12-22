/*
 * Copyright (C) 2026 Yukthi Systems Private Limited
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3
 * as published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * version 3 along with this program. If not, see
 * <https://www.gnu.org/licenses/>.
 */

import {
  useFetchInvoiceWithRevisions,
  useUpdateInitialInvoice,
} from "@/hooks/useInvoice";
import { useGetOrganizationDetail } from "@/hooks/useOrganization";
import { userInfoAtom } from "@/store/userInfo";
import { userProfileAtom } from "@/store/userProfile";
import { useAtomValue } from "jotai";
import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useLocation, useNavigate } from "react-router-dom";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { useToastify } from "@/hooks/useToastify";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import { BackButton, Button } from "@/components/common/Buttons";
import DateTimePicker from "@/components/common/DateTimePicker";
import { Input } from "@/components/common/Inputs";
import ReactSelect from "@/components/common/Dropdown";
import AccessDenied from "@/components/common/AccessDenied";
import DataLoading from "@/components/common/DataLoading";
import DataErrorWithReload from "@/components/common/DataErrorWithReload";
import { toDateTimeLocalStringDefault } from "@/utils/dateFormat";
import { useUserTimezone } from "@/hooks/useTimezone";
import { ArrowLeft, Bell, Edit, FileText, Settings } from "lucide-react";

const SectionTitle = ({ icon: Icon, title }) => (
  <div className="mb-6 flex items-center gap-3">
    <div className="bg-primary/10 rounded-lg p-2">
      <Icon className="text-primary h-5 w-5" />
    </div>
    <h2 className="text-foreground text-xl font-semibold">{title}</h2>
  </div>
);

const ReadOnlyField = ({ label, value }) => (
  <div className="text-left">
    <p className="text-foreground mb-1 text-sm font-medium">{label}</p>
    <div className="border-border bg-muted text-muted-foreground w-full rounded-md border p-2 text-sm">
      {value}
    </div>
  </div>
);

const ToggleCard = ({
  title,
  description,
  checked,
  onChange,
  onLabel,
  offLabel,
}) => (
  <div className="bg-card rounded-lg border p-4">
    <div className="flex items-center justify-between">
      <div className="text-left">
        <h3 className="text-foreground mb-1 text-sm font-medium">{title}</h3>
        <p className="text-muted-foreground text-xs">{description}</p>
      </div>
      <label className="relative inline-flex cursor-pointer items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={!!checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <div className="bg-muted peer-focus:ring-primary/20 peer peer-checked:bg-primary relative h-6 w-11 rounded-full peer-focus:ring-2 peer-focus:outline-none after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white"></div>
        <span className="text-foreground ml-3 text-sm font-medium">
          {checked ? onLabel : offLabel}
        </span>
      </label>
    </div>
  </div>
);

// Validation schema for edit invoice
const editInvoiceFormSchema = yup.object().shape({
  is_paid: yup.boolean().required("Payment status is required"),
  is_refundable: yup.boolean().required("Refundable status is required"),
  due_date: yup
    .string()
    .required("Due date is required")
    .test("is-valid-date", "Invalid due date", (value) => {
      if (!value) return false;
      const date = new Date(value);
      return date instanceof Date && !isNaN(date);
    }),
  alerts: yup.object().shape({
    send_notification: yup
      .boolean()
      .required("Notification setting is required"),
    notification_period: yup.number().when("send_notification", {
      is: true,
      then: (schema) =>
        schema
          .required(
            "Notification period is required when notifications are enabled",
          )
          .min(1, "Notification period must be at least 1 day")
          .max(365, "Notification period cannot exceed 365 days"),
      otherwise: (schema) => schema.nullable(),
    }),
    notify_users: yup.array().when("send_notification", {
      is: true,
      then: (schema) =>
        schema
          .min(
            1,
            "At least one email is required when notifications are enabled",
          )
          .max(10, "Maximum 10 email addresses allowed")
          .test(
            "unique-emails",
            "Duplicate email addresses are not allowed",
            function (emails) {
              if (!emails) return true;
              // Extract actual email values from potential objects
              const emailValues = emails.map((email) =>
                typeof email === "string" ? email : email?.value || email,
              );
              const unique = new Set(emailValues);
              return unique.size === emailValues.length;
            },
          )
          .test(
            "valid-format",
            "All selected emails must be valid",
            function (emails) {
              if (!emails) return true;
              // Handle both string array and object array formats from ReactSelect
              return emails.every((email) => {
                const emailValue =
                  typeof email === "string" ? email : email?.value || email;
                return (
                  typeof emailValue === "string" &&
                  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)
                );
              });
            },
          ),
      otherwise: (schema) => schema.optional(),
    }),
  }),
});

// Default values
const editInvoiceDefaultValues = {
  is_paid: false,
  is_refundable: false,
  due_date: "",
  alerts: {
    send_notification: false,
    notification_period: 7,
    notify_users: [],
  },
};

const EditInvoice = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const userInfo = useAtomValue(userInfoAtom);
  const { organization_id } = useAtomValue(userInfoAtom);
  const { permissions = [] } = useAtomValue(userProfileAtom) || {};
  const toast = useToastify();

  const searchParams = new URLSearchParams(location.search);
  const invoiceId = searchParams.get("invoice_id");

  // API hooks
  const {
    data: invoiceData,
    isLoading,
    isError,
    error,
  } = useFetchInvoiceWithRevisions(organization_id, invoiceId);
  const { mutate: updateInvoice, isPending } = useUpdateInitialInvoice();
  const { data: organizationDetails } =
    useGetOrganizationDetail(organization_id);

  // State for managing contact options
  const [contactOptions, setContactOptions] = useState([]);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
    reset,
  } = useForm({
    defaultValues: editInvoiceDefaultValues,
    resolver: yupResolver(editInvoiceFormSchema),
    mode: "onChange",
  });

  const sendNotification = watch("alerts.send_notification");
  const isPaid = watch("is_paid");
  const dueDate = watch("due_date");
  const { formatUserDateOnly } = useUserTimezone();

  // Set up contact options from organization details
  useEffect(() => {
    if (organizationDetails?.details?.contact_info) {
      const contacts = organizationDetails.details?.contact_info;

      let contactArray = [];
      if (Array.isArray(contacts)) {
        contactArray = contacts;
      } else if (typeof contacts === "object") {
        contactArray = Object.entries(contacts).map(([key, contact]) => ({
          ...contact,
          contact_id: key,
        }));
      }

      const options = [
        ...contactArray.map((contact) => ({
          value: contact.email || `${contact.name}@company.com`,
          label: `${contact.email || `${contact.name}@company.com`}`,
        })),
      ];

      setContactOptions(options);
    } else {
      setContactOptions([
        {
          value: "accounts@yukthi.com",
          label: "accounts@yukthi.com (Default)",
        },
      ]);
    }
  }, [organizationDetails]);

  // Populate form when data is loaded
  useEffect(() => {
    if (invoiceData?.data?.invoice) {
      const invoice = invoiceData.data.invoice;
      const alerts = invoice.alerts || {};

      reset({
        is_paid: invoice.is_paid || false,
        is_refundable: invoice.is_refundable || false,
        due_date: invoice.due_date
          ? toDateTimeLocalStringDefault(new Date(invoice.due_date))
          : "",
        alerts: {
          send_notification: alerts.send_notification || false,
          notification_period: alerts.notification_period || 7,
          notify_users: alerts.notify_users || [],
        },
      });
    }
  }, [invoiceData, reset]);

  const onSubmit = (formData) => {
    const notifyUsers = formData.alerts.notify_users || [];
    const emailList = notifyUsers.map((user) =>
      typeof user === "string" ? user : user.value || user,
    );

    const payload = {
      is_paid: formData.is_paid,
      is_refundable: formData.is_refundable,
      // Send UTC like the create form; without a timezone the server would
      // read this local time as UTC and shift the due date on every save
      due_date: new Date(formData.due_date).toISOString(),
      alerts: {
        send_notification: formData.alerts.send_notification,
        notification_period: formData.alerts.send_notification
          ? formData.alerts.notification_period
          : null,
        notify_users: formData.alerts.send_notification ? emailList : [],
      },
      invoice_date: invoiceData.data.invoice.invoice_date,
      invoice_id: invoiceId,
    };

    updateInvoice(
      {
        organization_id: organization_id,
        payload,
      },
      {
        onSuccess: () => {
          toast("success", "Invoice updated successfully");
          navigate("/crm/invoice");
        },
        onError: (error) => {
          const message =
            error.response?.data?.message || error.message || "Unknown error";
          const tracebackId = error.response?.data?.traceback_id;
          toast(
            "error",
            `Message: ${message}${tracebackId ? `\nTraceback ID: ${tracebackId}` : ""}`,
          );
        },
      },
    );
  };

  if (!permissions.includes("crm:invoice:edit")) {
    return (
      <AccessDenied content="You don't have permission to edit invoices." />
    );
  }

  if (isLoading) {
    return <DataLoading />;
  }

  if (isError) {
    return <DataErrorWithReload error={error} />;
  }

  // No invoice data
  if (!invoiceData?.data?.invoice) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center">
        <div className="text-muted-foreground">
          <p>Invoice not found</p>
        </div>
      </div>
    );
  }

  const invoice = invoiceData.data.invoice;

  return (
    <div className="bg-background min-h-screen">
      <div className="mx-auto w-full space-y-8 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <BackButton />
          <Breadcrumbs
            items={[
              { name: "CRM" },
              { name: "Invoices", link: "/crm/invoice" },
              {
                name: "View Invoice",
                link: `/crm/invoice/view?invoice_id=${invoice.invoice_id}`,
              },
              { name: "Edit Invoice" },
            ]}
          />
        </div>

        <div className="bg-card border-border overflow-hidden rounded-xl border">
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="divide-border divide-y"
          >
            {/* Header */}
            <div className="from-accent/30 bg-gradient-to-r to-transparent p-6">
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 rounded-lg p-2">
                  <Edit className="text-primary h-5 w-5" />
                </div>
                <div className="text-left">
                  <h1 className="text-foreground text-xl font-semibold">
                    Edit Invoice {invoice.invoice_id}
                  </h1>
                  <p className="text-muted-foreground text-sm">
                    Update the due date, notifications and payment status. To
                    change items or amounts, revise the invoice instead.
                  </p>
                </div>
              </div>
            </div>

            {/* Invoice Information */}
            <div className="p-6">
              <SectionTitle icon={FileText} title="Invoice Information" />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <ReadOnlyField label="Invoice ID" value={invoice.invoice_id} />
                <ReadOnlyField
                  label="Invoice Date"
                  value={formatUserDateOnly(invoice.invoice_date)}
                />
                <DateTimePicker
                  label="Due Date & Time"
                  value={dueDate}
                  onChange={(date) =>
                    setValue(
                      "due_date",
                      date ? toDateTimeLocalStringDefault(date) : "",
                      { shouldValidate: true },
                    )
                  }
                  includeTime={true}
                  placeholder="Select due date and time..."
                  isRequired={true}
                  error={errors?.due_date?.message}
                />
              </div>
            </div>

            {/* Notification Settings */}
            <div className="p-6">
              <SectionTitle icon={Bell} title="Notification Settings" />
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
                <ToggleCard
                  title="Enable Notifications"
                  description="Send notification emails for this invoice"
                  checked={sendNotification}
                  onChange={(checked) =>
                    setValue("alerts.send_notification", checked)
                  }
                  onLabel="Enabled"
                  offLabel="Disabled"
                />

                {sendNotification && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Input
                      label="Notification Period (Days)"
                      name="alerts.notification_period"
                      type="number"
                      register={register}
                      errors={errors}
                      min="1"
                      max="365"
                      placeholder="7"
                      isRequired
                    />
                    <ReactSelect
                      control={control}
                      name="alerts.notify_users"
                      label="Notify Users"
                      options={contactOptions}
                      errors={errors}
                      placeholder="Select users to notify..."
                      isMulti={true}
                      required={sendNotification}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Invoice Settings */}
            <div className="p-6">
              <SectionTitle icon={Settings} title="Invoice Settings" />
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <ToggleCard
                  title="Payment Status"
                  description="Mark if this invoice has been paid"
                  checked={isPaid}
                  onChange={(checked) => setValue("is_paid", checked)}
                  onLabel="Paid"
                  offLabel="Unpaid"
                />
              </div>
            </div>

            {/* Form Actions */}
            <div className="from-muted/30 bg-gradient-to-r to-transparent p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate("/crm/invoice")}
                  icon={ArrowLeft}
                >
                  Back to Invoices
                </Button>
                <Button
                  type="submit"
                  loading={isPending}
                  className="from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 bg-gradient-to-r text-white shadow-lg"
                >
                  {isPending ? "Updating Invoice..." : "Update Invoice"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default EditInvoice;
