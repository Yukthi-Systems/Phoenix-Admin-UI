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

// Quotas are stored in binary GB (GiB), matching Dovecot's quota accounting.
export const BYTES_PER_GB = 1024 ** 3;

// Smallest mailbox quota that can be allocated, in GB.
export const MIN_MAILBOX_QUOTA_GB = 0.2;
// Smallest Files quota that can be allocated, in GB.
export const MIN_FILES_QUOTA_GB = 0.1;

/** Raw (unrounded) GB from a byte count. Use for math, never for display. */
export const bytesToGB = (bytes) => {
  const n = Number(bytes);
  return Number.isFinite(n) && n > 0 ? n / BYTES_PER_GB : 0;
};

/**
 * Exact usage percentage from raw bytes and an allocated quota in GB.
 * Returns 0 when nothing is allocated (avoids divide-by-zero / Infinity).
 */
export const quotaPercent = (utilizedBytes, allocatedGB) => {
  const allocatedBytes = Number(allocatedGB) * BYTES_PER_GB;
  if (!Number.isFinite(allocatedBytes) || allocatedBytes <= 0) return 0;
  const used = Number(utilizedBytes);
  if (!Number.isFinite(used) || used <= 0) return 0;
  return (used / allocatedBytes) * 100;
};

/**
 * Format a percentage for display. Small non-zero usage shows as "<1%"
 * (or "<0.1%" with one decimal) instead of a misleading "0%".
 */
export const formatPercent = (percent, decimals = 0) => {
  const p = Number(percent) || 0;
  if (p <= 0) return "0%";
  const min = 1 / 10 ** decimals;
  if (p < min) return `<${min}%`;
  return `${p.toFixed(decimals)}%`;
};

/**
 * Format GB for display (2 decimals). Small non-zero usage shows as
 * "<0.01" instead of "0.00".
 */
export const formatGB = (gb) => {
  const n = Number(gb) || 0;
  if (n > 0 && n < 0.01) return "<0.01";
  return n.toFixed(2);
};
