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

import AccessDenied from "@/components/common/AccessDenied";
import Breadcrumbs from "@/components/common/Breadcrumbs";
import { useToastify } from "@/hooks/useToastify";
import { userProfileAtom } from "@/store/userProfile";
import {
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";
import moment from "moment-timezone";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { emailLogDefaultValue } from "./emailLogDefaultValue";
import { EUID_ERROR, isValidEuid, validationSchema } from "./validateSchema";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm, Controller } from "react-hook-form";
import Table from "@/components/shared/Table";
import NoDataFound from "@/components/common/NoDataFound";
import { Input, SelectField } from "@/components/common/Inputs";
import { useGetEmailLogs, useGetEmailLogsReq } from "@/hooks/useLogs";
import { userInfoAtom } from "@/store/userInfo";
import { DomainInfiniteSelectField } from "@/components/common/infiniteSelectors/DomainInfiniteSelectionField";
import {
  Mail,
  Clock,
  Activity,
  User,
  Filter,
  Calendar,
  Download,
} from "lucide-react";
import EmailFlowLogDetailsModal from "./EmailFlowModal";
import {
  getStatusColor,
  getStatusIcon,
  getTypeColor,
  getTypeIcon,
  normalizeMailFlowLog,
  statusOptions,
  typeOptions,
} from "./mailFlowConstants";
import { useUserTimezone } from "@/hooks/useTimezone";
import DateTimeRangePicker from "@/components/common/DateRangePicker";
import { useTablePagination } from "@/hooks/useTablePagination";
import useExport from "@/hooks/useExport";
import ExportModal from "@/components/common/ExportModal";
import { FIELD_MAPPINGS } from "@/constants/export";
import { getEmailLogs } from "@/api/logs";

function EmailFlowLog() {
  const { organization_id } = useAtomValue(userInfoAtom);
  const { permissions = [] } = useAtomValue(userProfileAtom) || {};
  const toast = useToastify();
  const [selected, setSelected] = useState(null);
  const { formatUserDateNice, convertToUTC, userTimezone } = useUserTimezone();
  const [show, setShow] = useState(false);
  const { pagination, onPaginationChange: setPagination } =
    useTablePagination();
  const [hasInitialLoad, setHasInitialLoad] = useState(false);
  const [dateValidationError, setDateValidationError] = useState("");

  // Get default date range (7 days back)
  const getDefaultDateRange = () => {
    const nowInUserTz = moment.tz(userTimezone);
    const sevenDaysAgoInUserTz = nowInUserTz.clone().subtract(7, "days");

    const nowStr = nowInUserTz.format("YYYY-MM-DDTHH:mm:ss");
    const sevenDaysAgoStr = sevenDaysAgoInUserTz.format("YYYY-MM-DDTHH:mm:ss");

    return {
      startDate: new Date(sevenDaysAgoStr),
      endDate: new Date(nowStr),
    };
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
    setValue,
    watch,
    getValues,
    reset,
  } = useForm({
    defaultValues: {
      ...emailLogDefaultValue,
      date_range: getDefaultDateRange(),
    },
    resolver: yupResolver(validationSchema),
    mode: "onChange",
  });

  const [logList, setLogList] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const { mutate, isPending } = useGetEmailLogs();
  const { mutate: requestEmailLogs, isPending: isRequesting } =
    useGetEmailLogsReq();

  const dateRange = watch("date_range");
  const domainName = watch("domain_name");
  // Wait for domain to be selected before initial load
  useEffect(() => {
    if (domainName && !hasInitialLoad) {
      fetchLogs(getValues());
      setHasInitialLoad(true);
    }
  }, [domainName, hasInitialLoad]);

  // Handle pagination changes (only after initial load)
  useEffect(() => {
    if (hasInitialLoad && domainName) {
      fetchLogs(getValues());
    }
  }, [pagination.pageIndex, pagination.pageSize]);

  // Date validation
  useEffect(() => {
    if (dateRange?.startDate && dateRange?.endDate) {
      const from = new Date(dateRange.startDate);
      const to = new Date(dateRange.endDate);

      if (from > to) {
        toast(
          "warning",
          "From date is after To date. Please check your date range.",
        );
      }

      const diffTime = Math.abs(to - from);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays > 30) {
        toast(
          "info",
          "Date range exceeds 30 days. Query may take longer to process.",
        );
      }
    }
  }, [dateRange, toast]);

  function removeEmptyValues(obj) {
    return Object.fromEntries(
      Object.entries(obj).filter(
        ([_, value]) => value !== "" && value !== null && value !== undefined,
      ),
    );
  }

  const convertDateRangeForAPI = (dateRange) => {
    if (!dateRange?.startDate || !dateRange?.endDate) return {};

    const startMoment = moment(dateRange.startDate).tz(userTimezone, true);
    const endMoment = moment(dateRange.endDate).tz(userTimezone, true);

    return {
      from_date: startMoment.utc().toISOString(),
      to_date: endMoment.utc().toISOString(),
    };
  };

  // Show the backend's own message (e.g. "Oops! Invalid input: to_email_ids:
  // Input should be a valid list") plus its traceback_id, so the toast alone
  // is enough to debug from - instead of axios's generic "status code 422".
  const getApiErrorMessage = (err, fallback) => {
    const data = err?.response?.data;
    const status = err?.response?.status;
    let message = data?.message;
    if (!message && typeof data?.detail === "string") message = data.detail;
    if (!message && status) message = `${fallback} (HTTP ${status})`;
    if (!message && err?.code === "ECONNABORTED")
      message = `${fallback}: the server took too long to respond`;
    // No response object = the browser hid it. For an API that is reachable,
    // that almost always means the server crashed (bare 500 without CORS
    // headers), not that the network is down.
    if (!message && err?.request && !err?.response)
      message = `${fallback}: the server returned an error with no readable response (likely a server crash - check the Admin API logs)`;
    if (!message) message = `${fallback}: ${err?.message || "network error"}`;
    return data?.traceback_id
      ? `${message} (Ref: ${data.traceback_id})`
      : message;
  };

  // The "To Email IDs" box is free text ("a@x.com, b@y.com") but the backend
  // expects to_email_ids as a list of strings - sending the raw string 422s.
  const parseEmailList = (value) =>
    (Array.isArray(value) ? value : String(value || "").split(/[,;\s]+/))
      .map((email) => String(email).trim())
      .filter(Boolean);

  // Builds the request body without mutating the form's own values.
  const buildSearchPayload = (values) => {
    const { date_range, to_email_ids, euid, ...rest } = values;
    return {
      ...removeEmptyValues(rest),
      // Stored lowercase; the form has already rejected the dashed UUID form.
      ...(euid ? { euid: String(euid).trim().toLowerCase() } : {}),
      date_range: convertDateRangeForAPI(date_range),
      to_email_ids: parseEmailList(to_email_ids),
      organization_id,
    };
  };

  const fetchLogs = async (filters) => {
    // Don't fetch if no domain is selected
    if (!filters.domain_name) {
      return;
    }

    const payload = buildSearchPayload(filters);

    mutate(
      {
        filters: payload,
        page: pagination.pageIndex + 1,
        pageSize: pagination.pageSize,
      },
      {
        onSuccess: (response) => {
          setLogList(response?.data || []);
          setTotalPages(response?.total_pages || 1);
          setTotalCount(response?.total_count || 0);
        },
        onError: (err) => {
          // Don't leave the previous search's rows on screen as if they
          // matched the current filters.
          setLogList([]);
          setTotalPages(1);
          setTotalCount(0);
          toast("error", getApiErrorMessage(err, "Failed to fetch email logs"));
        },
      },
    );
  };

  const requestLogs = () => {
    const currentValues = getValues();

    if (!currentValues.domain_name) {
      toast("error", "Please select a domain first");
      return;
    }

    requestEmailLogs(
      { filters: buildSearchPayload(currentValues) },
      {
        onSuccess: (response) => {
          setLogList(response?.data || []);
          setTotalPages(response?.total_pages || 1);
          setTotalCount(response?.total_count || 0);
          toast("success", "Email logs requested successfully");
        },
        onError: (err) => {
          toast(
            "error",
            getApiErrorMessage(err, "Failed to request email logs"),
          );
        },
      },
    );
  };

  const onSubmit = (formData) => {
    if (dateValidationError) {
      toast("error", dateValidationError);
      return;
    }

    if (!formData.domain_name) {
      toast("error", "Please select a domain first");
      return;
    }

    setPagination({ pageIndex: 0, pageSize: pagination.pageSize });
    fetchLogs(formData);
  };

  const handleClearFilters = () => {
    reset({
      ...emailLogDefaultValue,
      date_range: getDefaultDateRange(),
    });
    setDateValidationError("");
    setPagination({ pageIndex: 0, pageSize: pagination.pageSize });
  };

  const handleShow = (row) => {
    // Hand the modal the untouched API row so "Raw JSON Data" stays exact.
    setSelected(logList[row.index] ?? row.original);
    setShow(true);
  };

  const handleCancel = () => {
    setSelected(null);
    setShow(false);
  };

  // Handle date range validation
  const handleDateValidation = (error) => {
    setDateValidationError(error);
  };

  const columns = useMemo(
    () => [
      {
        accessorKey: "subject",
        header: "Subject",
        meta: { align: "left" },
        cell: ({ getValue, row }) => {
          const subject = getValue();
          const truncatedSubject =
            subject && subject.length > 50
              ? `${subject.substring(0, 50)}...`
              : subject;

          return (
            <div onClick={() => handleShow(row)} className="cursor-pointer">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary flex-shrink-0" />
                <span className="cursor-pointer text-primary hover:text-primary/80 hover:underline transition-colors">
                  {truncatedSubject || "No Subject"}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "from_email_id",
        header: "From",
        meta: { align: "left" },
        cell: ({ getValue }) => {
          const fromEmail = getValue();
          const truncatedEmail =
            fromEmail && fromEmail.length > 30
              ? `${fromEmail.substring(0, 30)}...`
              : fromEmail;

          return (
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <div className="truncate max-w-[200px]" title={fromEmail}>
                <span className="text-sm font-medium text-foreground">
                  {truncatedEmail || "Unknown"}
                </span>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "to_email_ids",
        header: "To",
        meta: { align: "left" },
        cell: ({ getValue }) => {
          const toEmails = getValue();
          const emailArray = Array.isArray(toEmails) ? toEmails : [];
          const displayEmail = emailArray[0];
          const hasMore = emailArray.length > 1;
          const truncatedEmail =
            displayEmail && displayEmail.length > 30
              ? `${displayEmail.substring(0, 30)}...`
              : displayEmail;

          return (
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <div
                className="truncate max-w-[200px]"
                title={emailArray.join(", ")}
              >
                <span className="text-sm font-medium text-foreground">
                  {truncatedEmail || "Unknown"}
                </span>
                {hasMore && (
                  <span className="text-xs text-muted-foreground ml-1">
                    +{emailArray.length - 1}
                  </span>
                )}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        meta: { align: "left" },
        cell: ({ getValue }) => {
          const status = getValue();
          return (
            <div className="flex items-center gap-2">
              {getStatusIcon(status)}
              <span className={`font-medium ${getStatusColor(status)}`}>
                {status || "Unknown"}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "type",
        header: "Type",
        meta: { align: "left" },
        cell: ({ getValue }) => {
          const type = getValue();
          return (
            <div className="flex items-center gap-2">
              {getTypeIcon(type)}
              <span className={`font-medium ${getTypeColor(type)}`}>
                {type || "Unknown"}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "email_timestamp",
        header: "Timestamp",
        meta: { align: "left" },
        cell: ({ getValue }) => {
          const timestamp = getValue();
          if (!timestamp)
            return <span className="text-muted-foreground">N/A</span>;
          return (
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-muted-foreground" />
              <div>
                <div className="text-sm font-medium text-foreground">
                  {formatUserDateNice(timestamp)}
                </div>
              </div>
            </div>
          );
        },
      },
    ],
    [permissions],
  );

  // Display-safe rows: a log with an unexpected field shape (e.g. from_email_id
  // or meta_data not being what the cells expect) must not crash the table.
  const tableRows = useMemo(
    () => (Array.isArray(logList) ? logList : []).map(normalizeMailFlowLog),
    [logList],
  );

  // Export: fetches every page matching the current filters (same request as
  // "Search Logs") and normalises each row so lists/meta_data export cleanly.
  const fetchEmailLogsForExport = useCallback(
    async ({ page, pageSize }) => {
      const formValues = getValues();
      if (!formValues.domain_name) {
        throw new Error("Please select a domain first");
      }
      // Export reads the form directly (no submit), so re-check the EUID.
      if (!isValidEuid(formValues.euid)) {
        throw new Error(EUID_ERROR);
      }
      const response = await getEmailLogs(
        buildSearchPayload(formValues),
        page,
        pageSize,
      );
      return {
        ...response,
        data: (Array.isArray(response?.data) ? response.data : []).map(
          normalizeMailFlowLog,
        ),
      };
    },
    // buildSearchPayload only depends on organization_id and the timezone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getValues, organization_id, userTimezone],
  );

  const {
    isExportModalOpen,
    exportConfig,
    handleExport,
    handleExportModalClose,
    isExportAvailable,
  } = useExport(
    "email_flow_logs",
    fetchEmailLogsForExport,
    {},
    FIELD_MAPPINGS.email_flow_logs,
  );

  const table = useReactTable({
    data: tableRows,
    columns,
    pageCount: totalPages,
    manualPagination: true,
    getPaginationRowModel: getPaginationRowModel(),
    onPaginationChange: setPagination,
    state: { pagination },
    getCoreRowModel: getCoreRowModel(),
  });

  if (!permissions.includes("logs:mail_flow:view")) {
    return <AccessDenied content="Don't have access to view email flow logs" />;
  }

  return (
    <>
      <div className="px-2 w-full h-full flex flex-col overflow-hidden">
        <div className="w-full flex justify-between items-center mb-4 shrink-0">
          <Breadcrumbs
            items={[{ name: "Logs" }, { name: "Email Flow Logs" }]}
          />
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Activity className="w-4 h-4" />
            <span>{totalCount} total records</span>
          </div>
        </div>

        {/* Filter Section */}
        <div className="w-full bg-card rounded-lg shadow-sm border border-border mb-4 shrink-0">
          <div className="p-4 border-b border-border">
            <div className="flex items-center gap-2 mb-4">
              <Filter className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">
                Filter Email Flow Logs
              </h3>
            </div>

            <form onSubmit={handleSubmit(onSubmit)}>
              <div className="w-full mt-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 px-4 pt-3 gap-6">
                {/* Domain Selection - Required */}
                <DomainInfiniteSelectField
                  name="domain_name"
                  label="Domain"
                  control={control}
                  errors={errors}
                  url={`/domain/list/${organization_id}`}
                  required={true}
                  placeholder="Select domain..."
                />

                <Input
                  label="Subject"
                  name="subject"
                  register={register}
                  errors={errors}
                  placeholder="Enter the subject"
                />

                <Input
                  label="From Email Id"
                  name="from_email_id"
                  register={register}
                  errors={errors}
                  placeholder="Enter sender's email"
                />

                <SelectField
                  label="Log Status"
                  name="log_status"
                  register={register}
                  errors={errors}
                  options={statusOptions}
                />

                <SelectField
                  label="Log Type"
                  name="log_type"
                  register={register}
                  errors={errors}
                  options={typeOptions}
                />

                <Input
                  label="EUID"
                  name="euid"
                  register={register}
                  errors={errors}
                  placeholder="32-character EUID (no dashes)"
                />

                <Input
                  label="To Email IDs (comma separated)"
                  name="to_email_ids"
                  register={register}
                  errors={errors}
                  placeholder="Enter recipient emails separated by commas"
                />

                {/* DateTime Range Picker */}
                <div className="md:col-span-2 lg:col-span-1">
                  <Controller
                    name="date_range"
                    control={control}
                    render={({ field: { onChange, value } }) => (
                      <DateTimeRangePicker
                        disabledFutureDates
                        value={value}
                        onChange={onChange}
                        label="Date Range"
                        isRequired
                        placeholder="Select date range..."
                        includeTime={true}
                        defaultStartTime="00:00"
                        defaultEndTime="23:59"
                        resetTimesOnClear
                        maxDays={30}
                        onValidation={handleDateValidation}
                        error={dateValidationError}
                        isClearable
                      />
                    )}
                  />
                </div>

                {/* Buttons */}
                <div className="flex gap-2 md:col-span-2 lg:col-span-4">
                  <button
                    type="submit"
                    disabled={isPending || !domainName || !!dateValidationError}
                    className="border h-10 px-4 rounded bg-primary text-primary-foreground hover:bg-primary/90 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm hover:shadow-md w-fit"
                  >
                    {isPending ? "Loading..." : "Search Logs"}
                  </button>

                  {/* Request Logs - commented out for now */}
                  {/* <button
                    type="button"
                    disabled={
                      isRequesting || !domainName || !!dateValidationError
                    }
                    onClick={requestLogs}
                    className="border h-10 px-4 rounded bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm hover:shadow-md w-fit"
                  >
                    {isRequesting ? "Loading..." : "Request Logs"}
                  </button> */}

                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="border h-10 px-4 rounded bg-accent text-accent-foreground hover:bg-accent/80 transition-all duration-200 shadow-sm hover:shadow-md w-fit"
                  >
                    Clear Filters
                  </button>

                  {/* Export Button */}
                  {isExportAvailable && (
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={totalCount === 0 || isPending}
                      className="bg-background text-foreground hover:bg-muted border-border flex h-10 w-fit items-center gap-2 rounded border px-4 shadow-sm transition-all duration-200 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                      title={
                        totalCount === 0
                          ? "No email flow logs to export"
                          : "Export Email Flow Logs"
                      }
                    >
                      <Download className="h-4 w-4" />
                      Export
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Results Section */}
        <div className="w-full bg-card rounded-lg shadow-sm border border-border flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                Email Flow Log Results
              </h3>
              <div className="flex items-center gap-4">
                {dateRange?.startDate && dateRange?.endDate && (
                  <div className="text-muted-foreground flex items-center gap-1 text-xs">
                    <Calendar className="h-3 w-3" />
                    <span>
                      {new Date(dateRange.startDate)
                        .toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                        .replace(/ /g, " ")}{" "}
                      -{" "}
                      {new Date(dateRange.endDate)
                        .toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                        .replace(/ /g, " ")}
                    </span>
                  </div>
                )}
                <div className="text-sm text-muted-foreground">
                  Showing {logList.length} of {totalCount} records
                </div>
              </div>
            </div>
          </div>

          <div className="w-full flex-1 min-h-0 overflow-hidden">
            {!domainName ? (
              <div className="flex items-center justify-center h-full min-h-[400px]">
                <div className="text-center text-muted-foreground">
                  <p className="text-lg mb-2">Please Select a Domain</p>
                  <p className="text-sm">
                    Choose a domain from the dropdown above to view email flow
                    logs
                  </p>
                </div>
              </div>
            ) : logList.length !== 0 || isPending ? (
              <Table
                totalCount={totalCount}
                table={table}
                isLoading={isPending}
                fillContainer
              />
            ) : (
              <div className="p-8">
                <NoDataFound content="No email flow logs found matching your criteria" />
              </div>
            )}
          </div>
        </div>
      </div>

      <EmailFlowLogDetailsModal
        isOpen={show}
        emailLog={selected}
        onClose={handleCancel}
      />

      <ExportModal
        isOpen={isExportModalOpen}
        onClose={handleExportModalClose}
        exportConfig={exportConfig}
        title="Export Email Flow Logs"
        description="Export email flow logs matching the current filters (domain, date range, etc.). This may take a few minutes for large date ranges."
      />
    </>
  );
}

export default EmailFlowLog;
