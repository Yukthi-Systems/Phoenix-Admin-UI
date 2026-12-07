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

// Log types and the statuses each one can report, exactly as the backend
// stores them (values are sent as-is in log_type / log_status filters).
export const MAIL_FLOW_TYPE_STATUSES = {
  Cloud: ["Disclaimer-Added", "Validated"],
  DKIM: ["DKIM Failed", "DKIM Passed", "DKIM Signing"],
  Incoming: ["Accepted", "Blocked", "Discarded", "Moved", "Passed"],
  Outgoing: [
    "Blocked",
    "Bounced",
    "Deferred",
    "Deleted",
    "Delivered",
    "Expired",
  ],
  Relay: ["Deleted", "Quarantined", "SpamCheck", "Success"],
};

export const MAIL_FLOW_TYPES = Object.keys(MAIL_FLOW_TYPE_STATUSES);

const ALL_STATUSES = [
  ...new Set(Object.values(MAIL_FLOW_TYPE_STATUSES).flat()),
].sort((a, b) => a.localeCompare(b));

// The type filter always offers every type, whatever status is selected.
export const typeOptions = [
  { value: "", label: "All Types" },
  ...MAIL_FLOW_TYPES.map((type) => ({ value: type, label: type })),
];

// The status filter always offers every status, whatever type is selected.
export const statusOptions = [
  { value: "", label: "All Statuses" },
  ...ALL_STATUSES.map((status) => ({ value: status, label: status })),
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
