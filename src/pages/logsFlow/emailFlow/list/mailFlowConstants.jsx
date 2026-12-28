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
  Activity,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  KeyRound,
  Layers,
  Server,
  XCircle,
} from "lucide-react";

// Log types offered in the Type filter: the backend team's list, in their
// order, spelled as the backend stores them (sent as-is in log_type). Rows of
// other types (Cloud, Relay) still get their colour/icon from TYPE_STYLES.
export const MAIL_FLOW_TYPES = ["Incoming", "Outgoing", "DKIM"];

// Statuses offered in the Status filter: the backend team's list of valid
// statuses, in their order (sent as-is in log_status). Log rows can still
// carry other statuses; getStatusTone below colours those too.
const FILTER_STATUSES = [
  "Delivered",
  "Accepted",
  "Blocked",
  "Discarded",
  "Moved",
  "Passed",
  "Deferred",
  "Bounced",
  "Expired",
  "DKIM Passed",
];

// The type filter always offers every type, whatever status is selected.
export const typeOptions = [
  { value: "", label: "All Types" },
  ...MAIL_FLOW_TYPES.map((type) => ({ value: type, label: type })),
];

// The status filter always offers every status, whatever type is selected.
export const statusOptions = [
  { value: "", label: "All Statuses" },
  ...FILTER_STATUSES.map((status) => ({ value: status, label: status })),
];

const SUCCESS_STATUSES = [
  "validated",
  "disclaimer-added",
  "dkim passed",
  "dkim signing",
  "accepted",
  "passed",
  "delivered",
  "success",
  "sent",
];
const ERROR_STATUSES = [
  "dkim failed",
  "blocked",
  "bounced",
  "discarded",
  "expired",
  "quarantined",
  "failed",
  "rejected",
];
const WARNING_STATUSES = [
  "deferred",
  "deleted",
  "moved",
  "spamcheck",
  "continue",
  "pending",
  "processing",
];

const getStatusTone = (status) => {
  const s = status?.toLowerCase();
  if (SUCCESS_STATUSES.includes(s)) return "success";
  if (ERROR_STATUSES.includes(s)) return "error";
  if (WARNING_STATUSES.includes(s)) return "warning";
  return "neutral";
};

export const getStatusColor = (status) =>
  ({
    success: "text-success",
    error: "text-destructive",
    warning: "text-warning",
    neutral: "text-muted-foreground",
  })[getStatusTone(status)];

export const getStatusIcon = (status, size = "w-4 h-4") => {
  const className = `${size} ${getStatusColor(status)}`;
  switch (getStatusTone(status)) {
    case "success":
      return <CheckCircle className={className} />;
    case "error":
      return <XCircle className={className} />;
    case "warning":
      return <AlertCircle className={className} />;
    default:
      return <Activity className={className} />;
  }
};

const TYPE_STYLES = {
  cloud: { color: "text-purple-600", Icon: Layers },
  dkim: { color: "text-amber-600", Icon: KeyRound },
  incoming: { color: "text-emerald-600", Icon: ArrowDownLeft },
  outgoing: { color: "text-indigo-600", Icon: ArrowUpRight },
  relay: { color: "text-blue-600", Icon: Server },
};

export const getTypeColor = (type) =>
  TYPE_STYLES[type?.toLowerCase()]?.color || "text-muted-foreground";

export const getTypeIcon = (type, size = "w-4 h-4") => {
  const style = TYPE_STYLES[type?.toLowerCase()];
  const Icon = style?.Icon || Activity;
  return (
    <Icon className={`${size} ${style?.color || "text-muted-foreground"}`} />
  );
};

// ---------------------------------------------------------------------------
// Log normalisation
// meta_data is a ClickHouse JSON column, so its shape differs per log type
// (Outgoing vs Incoming, etc.) and fields can arrive as strings, numbers,
// objects or arrays. Rendering an object/array directly as a React child, or
// calling .map/.substring on a non-array/non-string, crashes the whole page.
// Everything the UI renders goes through these helpers first.
// ---------------------------------------------------------------------------

const parseMaybeJSON = (value) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
};

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const asObject = (value) => {
  const parsed = parseMaybeJSON(value);
  return isPlainObject(parsed) ? parsed : {};
};

export const asArray = (value) => {
  const parsed = parseMaybeJSON(value);
  if (Array.isArray(parsed)) return parsed;
  if (parsed === null || parsed === undefined || parsed === "") return [];
  return [parsed];
};

// Safe text for any value: never returns an object, so it is always a valid
// React child.
export const toDisplayText = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
};

const toTextList = (value) => asArray(value).map(toDisplayText).filter(Boolean);

// Returns a display-safe copy of a mail flow log row.
export const normalizeMailFlowLog = (log) => {
  if (!isPlainObject(log)) return {};
  const metaData = asObject(log.meta_data);

  return {
    ...log,
    euid: toDisplayText(log.euid),
    subject: toDisplayText(log.subject),
    from_email_id: toDisplayText(log.from_email_id),
    to_email_ids: toTextList(log.to_email_ids),
    email_domains: toTextList(log.email_domains),
    type: toDisplayText(log.type),
    status: toDisplayText(log.status),
    status_description: toDisplayText(log.status_description),
    meta_data: {
      ...metaData,
      debug_info: asObject(metaData.debug_info),
      received_headers: asArray(metaData.received_headers).map((header) => {
        const parsed = parseMaybeJSON(header);
        return isPlainObject(parsed)
          ? parsed
          : { received_header_from: toDisplayText(parsed) };
      }),
    },
  };
};
