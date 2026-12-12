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

import { getLoginLogs } from "@/api/logs";
import { getMailboxes } from "@/api/mailbox";
import { runInBatches } from "@/utils/batchUtils";

// Agreed cap for login exports: at most 1,000 rows per file.
export const LOGIN_EXPORT_MAX = 1000;
const PER_MAILBOX_CONCURRENCY = 6;

const loadExcelJS = () => import("exceljs").then((module) => module.default);

// Times are shown in the user's time zone - said once, in the header.
const timeHeader = (label, timezone) =>
  timezone ? `${label} (${timezone})` : label;

/**
 * Builds and downloads a plain one-table workbook. Domain and Date Range are
 * columns on every row, so rows stay self-explanatory when filtered, sorted
 * or copied elsewhere.
 */
const downloadWorkbook = async ({ sheetName, columns, rows, filename }) => {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);

  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width;
  });

  const header = sheet.addRow(columns.map((column) => column.header));
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE5E7EB" },
    };
    cell.border = { bottom: { style: "thin" } };
  });

  rows.forEach((row) => sheet.addRow(columns.map((column) => row[column.key])));

  // Keep the header visible while scrolling and let them sort/filter it.
  sheet.views = [{ state: "frozen", ySplit: header.number }];
  sheet.autoFilter = {
    from: { row: header.number, column: 1 },
    to: { row: header.number + rows.length, column: columns.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const dateRangeLabel = (filters, formatDate) =>
  `${formatDate(filters.date_range.from_date)} to ${formatDate(filters.date_range.to_date)}`;

const buildFilename = (prefix, domain, rangeDays) =>
  [
    prefix,
    domain,
    rangeDays?.from && rangeDays?.to
      ? `${rangeDays.from}_to_${rangeDays.to}`
      : null,
  ]
    .filter(Boolean)
    .join("_");

/**
 * Every individual login (exact time + IP) for the current search - same
 * domain/email/IP/date filters as the table - newest first, up to
 * LOGIN_EXPORT_MAX records.
 */
export const exportLoginHistory = async ({
  filters,
  formatDate,
  timezone,
  rangeDays,
}) => {
  const response = await getLoginLogs(filters, 1, LOGIN_EXPORT_MAX);
  const logs = response?.data || [];
  if (logs.length === 0) {
    throw new Error("No logins found for the selected filters");
  }
  const totalAvailable = response?.total_count ?? logs.length;

  const range = dateRangeLabel(filters, formatDate);

  await downloadWorkbook({
    sheetName: "Login History",
    columns: [
      { key: "domain", header: "Domain", width: 24 },
      { key: "email_id", header: "Email", width: 36 },
      {
        key: "timestamp",
        header: timeHeader("Login Time", timezone),
        width: 30,
      },
      { key: "origin_ip", header: "IP Address", width: 18 },
      { key: "range", header: "Date Range", width: 46 },
    ],
    rows: logs.map((log) => ({
      domain: filters.domain_name,
      email_id: log.email_id,
      timestamp: log.timestamp ? formatDate(log.timestamp) : "",
      origin_ip: log.origin_ip,
      range,
    })),
    filename: buildFilename("login_history", filters.domain_name, rangeDays),
  });

  return { totalRecords: logs.length, totalAvailable };
};

/**
 * One row per mailbox in the domain: last login time/IP and number of logins
 * within the selected date range. The search API returns newest first, so a
 * page_size=1 query filtered by email gives that mailbox's last login, and its
 * total_count gives the number of logins in the range.
 */
export const exportLastLoginPerMailbox = async ({
  filters,
  formatDate,
  timezone,
  rangeDays, // { from: "YYYY-MM-DD", to: "YYYY-MM-DD" } in the user's time zone, for the filename
  onProgress,
}) => {
  const mailboxResponse = await getMailboxes(
    filters.domain_name,
    1,
    LOGIN_EXPORT_MAX,
  );
  const mailboxes = mailboxResponse?.mailboxes || [];
  if (mailboxes.length === 0) {
    throw new Error(`No mailboxes found in ${filters.domain_name}`);
  }

  // "All mailboxes" - drop the table's email/IP filters, keep domain + dates.
  const {
    email_id: _emailId,
    origin_ip_address: _originIp,
    ...baseFilters
  } = filters;

  const lastLogins = new Map();
  let done = 0;
  const results = await runInBatches(
    mailboxes,
    async (mailbox) => {
      try {
        const response = await getLoginLogs(
          { ...baseFilters, email_id: mailbox.email },
          1,
          1,
        );
        lastLogins.set(mailbox.email, {
          last: response?.data?.[0] || null,
          count: response?.total_count ?? 0,
        });
      } finally {
        done += 1;
        onProgress?.(done, mailboxes.length);
      }
    },
    PER_MAILBOX_CONCURRENCY,
  );

  const failed = new Set(results.filter((r) => !r.ok).map((r) => r.item.email));

  const range = dateRangeLabel(filters, formatDate);

  const rows = mailboxes.map((mailbox) => {
    const info = lastLogins.get(mailbox.email);
    let lastLogin = "No login in selected range";
    if (failed.has(mailbox.email)) lastLogin = "Could not fetch - retry";
    else if (info?.last?.timestamp) lastLogin = formatDate(info.last.timestamp);

    return {
      domain: filters.domain_name,
      email: mailbox.email,
      status: mailbox.is_enabled ? "Active" : "Inactive",
      last_login: lastLogin,
      last_ip: info?.last?.origin_ip || "",
      login_count: failed.has(mailbox.email) ? "" : (info?.count ?? 0),
      range,
    };
  });

  // Most recently active first; mailboxes with no login go to the bottom.
  rows.sort((a, b) => {
    const ta = lastLogins.get(a.email)?.last?.timestamp || "";
    const tb = lastLogins.get(b.email)?.last?.timestamp || "";
    return tb.localeCompare(ta);
  });

  const totalMailboxes = mailboxResponse?.total_rows ?? mailboxes.length;

  await downloadWorkbook({
    sheetName: "Last Login",
    columns: [
      { key: "domain", header: "Domain", width: 24 },
      { key: "email", header: "Mailbox", width: 36 },
      { key: "status", header: "Mailbox Status", width: 16 },
      {
        key: "last_login",
        header: timeHeader("Last Login", timezone),
        width: 30,
      },
      { key: "last_ip", header: "Last Login IP", width: 18 },
      { key: "login_count", header: "Logins in Range", width: 16 },
      { key: "range", header: "Date Range", width: 46 },
    ],
    rows,
    filename: buildFilename("last_login", filters.domain_name, rangeDays),
  });

  return {
    totalRecords: rows.length,
    failedCount: failed.size,
    totalMailboxes,
  };
};
