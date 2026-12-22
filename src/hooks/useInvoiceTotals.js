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

import { useEffect, useState } from "react";
import { toFixedNumber } from "@/utils/numberFormat";

export const calculateInvoiceTotals = ({
  items,
  taxType,
  sgstRate,
  cgstRate,
  igstRate,
}) => {
  const subtotal = toFixedNumber(
    (items || []).reduce(
      (sum, item) => sum + (parseFloat(item.amount) || 0),
      0,
    ),
  );
  const isIgst = taxType === "igst";
  const sgstAmount = isIgst ? 0 : (subtotal * (sgstRate || 0)) / 100;
  const cgstAmount = isIgst ? 0 : (subtotal * (cgstRate || 0)) / 100;
  const igstAmount = isIgst ? (subtotal * (igstRate || 0)) / 100 : 0;
  const taxAmount = sgstAmount + cgstAmount + igstAmount;

  return {
    subtotal,
    sgstAmount,
    cgstAmount,
    igstAmount,
    taxAmount,
    calculatedTotal: toFixedNumber(subtotal + taxAmount),
    // Identifies the inputs a manual override was entered against
    signature: [subtotal, taxType, sgstRate, cgstRate, igstRate].join("|"),
  };
};


export function useInvoiceTotals({
  items,
  taxType,
  sgstRate,
  cgstRate,
  igstRate,
  initialRoundOff = false,
  initialManualTotal = "",
}) {
  const { signature, ...totals } = calculateInvoiceTotals({
    items,
    taxType,
    sgstRate,
    cgstRate,
    igstRate,
  });

  const [roundOffEnabled, setRoundOffEnabled] = useState(initialRoundOff);
  const [override, setOverride] = useState({
    value: String(initialManualTotal ?? ""),
    signature,
  });

  const manualTotalAmount =
    override.signature === signature ? override.value : "";

  useEffect(() => {
    setOverride((prev) =>
      prev.value && prev.signature !== signature
        ? { value: "", signature }
        : prev,
    );
  }, [signature]);

  const roundedTotal = Math.round(totals.calculatedTotal);

  let totalAmount = totals.calculatedTotal;
  if (manualTotalAmount !== "") {
    totalAmount = parseFloat(manualTotalAmount) || 0;
  } else if (roundOffEnabled) {
    totalAmount = roundedTotal;
  }

  const handleRoundOffToggle = (enabled) => {
    setRoundOffEnabled(enabled);
    setOverride({ value: "", signature });
  };

  const handleManualTotalChange = (e) => {
    const value = e.target.value;
    setOverride({ value, signature });
    if (value) setRoundOffEnabled(false);
  };

  // Restore the round-off / override of a saved invoice. A saved total that
  // doesn't match its own items and tax was a manual override.
  const loadSavedTotals = ({ roundOff, savedTotal, ...inputs }) => {
    const saved = calculateInvoiceTotals(inputs);
    const amount = parseFloat(savedTotal);
    const isOverride =
      !roundOff &&
      !isNaN(amount) &&
      Math.abs(amount - saved.calculatedTotal) > 0.011;

    setRoundOffEnabled(!!roundOff);
    setOverride({
      value: isOverride ? String(amount) : "",
      signature: saved.signature,
    });
  };

  return {
    ...totals,
    totalAmount,
    manualTotalAmount,
    roundOffEnabled,
    roundOffAmount: roundOffEnabled
      ? Math.abs(totals.calculatedTotal - roundedTotal)
      : 0,
    handleRoundOffToggle,
    handleManualTotalChange,
    loadSavedTotals,
  };
}
