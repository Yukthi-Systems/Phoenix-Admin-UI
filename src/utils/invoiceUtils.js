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

import { toDateTimeLocalStringDefault } from "@/utils/dateFormat";

export const INVOICE_TEMPLATE_LABELS = {
  "standard-v1": "Standard V1 (Tax Invoice)",
  "standard-v2": "Standard V2 (Proforma Invoice)",
};

export const DEFAULT_DUE_DAYS = 30;

export const getDefaultDueDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + DEFAULT_DUE_DAYS);
  return date;
};

// Today as YYYY-MM-DD in local time (toISOString() would give yesterday's
// date during the early morning in IST).
export const getTodayDateString = () =>
  toDateTimeLocalStringDefault(new Date()).slice(0, 10);

// Invoice numbers contain "/" (e.g. 2026-27/001), which isn't allowed in
// file names.
export const getInvoiceFileName = (invoiceId) =>
  `YSPL-${String(invoiceId ?? "").replace(/[\\/:*?"<>|]+/g, "-")}.pdf`;

export const downloadInvoiceBlob = (data, invoiceId) => {
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/pdf" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = getInvoiceFileName(invoiceId);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Give the browser time to start reading the blob before releasing it
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
