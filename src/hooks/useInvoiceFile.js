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

import { useState } from "react";
import {
  downloadInvoiceRevision,
  fetchInvoiceWithRevisions,
} from "@/api/invoice";
import { useToastify } from "@/hooks/useToastify";
import { downloadInvoiceBlob } from "@/utils/invoiceUtils";

/**
 * Preview / download the stored PDF of a created invoice. Without a
 * revision_id the latest revision is used.
 */
export function useInvoiceFile() {
  const toast = useToastify();
  const [preview, setPreview] = useState(null);
  const [pending, setPending] = useState(null);

  const run = async (action, target, onFile) => {
    if (pending) return;
    setPending({ action, ...target });
    try {
      const { organization_id, invoice_id } = target;
      let { revision_id } = target;
      if (!revision_id) {
        const res = await fetchInvoiceWithRevisions(
          organization_id,
          invoice_id,
        );
        // Revisions are returned newest first
        revision_id = res?.data?.revisions?.[0]?.revision_id;
        if (!revision_id) throw new Error("This invoice has no revisions yet.");
      }
      onFile(await downloadInvoiceRevision(organization_id, revision_id));
    } catch (error) {
      toast("error", error?.message || `Failed to ${action} invoice`);
    } finally {
      setPending(null);
    }
  };

  return {
    preview,
    pending,
    closePreview: () => setPreview(null),
    previewInvoice: (target) =>
      run("preview", target, (file) =>
        setPreview({ file, invoice_id: target.invoice_id }),
      ),
    downloadInvoice: (target) =>
      run("download", target, (file) => {
        downloadInvoiceBlob(file, target.invoice_id);
        toast("success", "Invoice downloaded successfully!");
      }),
  };
}
