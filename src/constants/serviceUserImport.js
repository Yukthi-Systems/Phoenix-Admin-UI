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

// Bulk import (CSV / Excel) columns for giving existing identities access to
// a service: Chat, Tasks & Calendar and Files users pages. Built per domain
// because every row must belong to the domain selected on the page - the
// create endpoints take the domain separately.

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const buildServiceUserImportFields = (
  domainName,
  { withFileOptions = false } = {},
) => {
  const domain = (domainName || "example.com").toLowerCase();

  const fields = [
    {
      key: "email",
      header: "Email",
      csvHeader: "Email",
      type: "string",
      required: true,
      unique: true,
      width: 35,
      sampleValue: `user1@${domain}`,
      sampleValue2: `user2@${domain}`,
      validate: (value) => {
        const email = String(value).trim().toLowerCase();
        if (!EMAIL_REGEX.test(email)) {
          throw new Error(`"${value}" is not a valid email address`);
        }
        if (!email.endsWith(`@${domain}`)) {
          throw new Error(
            `${email} is not in ${domain} - only identities of the selected domain can be added`,
          );
        }
        return email;
      },
    },
  ];

  if (withFileOptions) {
    fields.push(
      {
        key: "quota_allocated",
        header: "Quota (GB)",
        csvHeader: "Quota (GB)",
        type: "number",
        required: false,
        width: 12,
        defaultValue: 1,
        sampleValue: 1,
        sampleValue2: 2,
        validate: (value) => {
          const quota = Number(value);
          if (!Number.isFinite(quota) || quota <= 0) {
            throw new Error("Quota must be a number bigger than 0");
          }
          return quota;
        },
      },
      {
        key: "enable_user",
        header: "Enable User",
        csvHeader: "Enable User",
        // Yes/No, True/False, 1/0 - parsed by importUtils' boolean handling.
        // Blank = Yes, same as the "Enable user immediately" default.
        type: "boolean",
        required: false,
        width: 12,
        defaultValue: true,
        sampleValue: "Yes",
        sampleValue2: "No",
      },
    );
  }

  return fields;
};
