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

import React from "react";
import {
  bytesToGB,
  quotaPercent,
  formatPercent,
  formatGB,
} from "@/utils/quota";

/**
 * Pass `utilizedBytes` (raw bytes) when available: the percentage is then
 * computed from exact bytes instead of a pre-rounded GB value, which would
 * skew small quotas (e.g. 0.02 / 0.05 GB = 40% when the real usage is 32%).
 */
const ProgressBar = ({
  utilized,
  utilizedBytes,
  allocated,
  showValues = true,
  className = "",
}) => {
  const hasBytes = utilizedBytes !== undefined && utilizedBytes !== null;
  const utilizedGb = hasBytes
    ? bytesToGB(utilizedBytes)
    : parseFloat(utilized) || 0;
  const allocatedGb = parseFloat(allocated) || 0;
  const percentage = hasBytes
    ? quotaPercent(utilizedBytes, allocatedGb)
    : allocatedGb > 0
      ? (utilizedGb / allocatedGb) * 100
      : 0;
  const remainingGb = Math.max(allocatedGb - utilizedGb, 0);

  // Determine color based on percentage
  let barColor = "bg-primary";
  let textColor = "text-primary";
  if (percentage > 85) {
    barColor = "bg-destructive";
    textColor = "text-destructive";
  } else if (percentage > 70) {
    barColor = "bg-warning";
    textColor = "text-warning";
  }

  const tooltipText = `Utilized: ${formatGB(utilizedGb)} GB / Allocated: ${formatGB(allocatedGb)} GB (${formatGB(remainingGb)} GB remaining)`;

  return (
    <div className={`w-full max-w-[280px] ${className}`} title={tooltipText}>
      {/* Progress Bar with Percentage */}
      <div className="flex items-center gap-2 mb-1">
        <div className="relative flex-1 h-2 bg-muted  border-[0.5px] border-border/40 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 rounded-full ${barColor}`}
            style={{ width: `${Math.min(percentage, 100)}%` }}
          ></div>
        </div>
        <span className={`text-xs font-medium min-w-max ${textColor}`}>
          {formatPercent(percentage)}
        </span>
      </div>

      {/* Values Display - Compact Two Line */}
      {showValues && (
        <div className="flex justify-between items-center text-xs text-muted-foreground">
          <span>
            {formatGB(utilizedGb)} GB / {formatGB(allocatedGb)} GB
          </span>
        </div>
      )}
    </div>
  );
};

export default ProgressBar;
