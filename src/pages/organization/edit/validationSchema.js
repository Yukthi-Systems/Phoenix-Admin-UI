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

import * as yup from "yup";
import { getBranchesError } from "@/utils/branchValidation";
import {
  CONTACT_PHONE_FORMAT_MESSAGE,
  getContactPhoneError,
} from "../add/contactValidation";

export const organizationFormSchema = yup.object().shape({
  name: yup
    .string()
    .required("Organization name is required")
    .min(2, "Organization name must be at least 2 characters")
    .max(150, "Organization name has maximum 150 characters")
    .matches(
      /^[a-zA-Z0-9 _-]+$/,
      "Organization name can only contain letters, numbers, spaces, hyphens, and underscores",
    ),
  email_service_enabled: yup
    .boolean()
    .required("Email service status is required"),
  chat_service_enabled: yup
    .boolean()
    .required("Chat service status is required"),
  file_service_enabled: yup
    .boolean()
    .required("File service status is required"),
  tasks_service_enabled: yup
    .boolean()
    .required("Tasks & Calendar service status is required"),

  details: yup.object().shape({
    description: yup.string().optional(),
    gst_number: yup.string().optional(),
    website: yup.string().optional().url("Invalid website URL"),

    branches: yup.object().test("valid-branches", function (value) {
      if (!value || typeof value !== "object") {
        return this.createError({ message: "At least one branch is required" });
      }
      const error = getBranchesError(value);
      return error ? this.createError({ message: error }) : true;
    }),
    contact_info: yup
      .object()
      .test("contact-phone-validation", function (value) {
        if (!value || typeof value !== "object") return true;
        // Removed contacts linger in the map as undefined - skip them.
        for (const contact of Object.values(value)) {
          if (!contact) continue;
          if (getContactPhoneError(contact)) {
            const name = String(contact.name ?? "").trim();
            return this.createError({
              message: `${name ? `Contact "${name}"` : "A contact"}: ${CONTACT_PHONE_FORMAT_MESSAGE}`,
            });
          }
        }
        return true;
      }),
  }),

  parent_organization_id: yup.string(),
});
