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
import { Download } from "lucide-react";
import EditModelBox from "@/components/common/EditModelBox";
import { Button } from "@/components/common/Buttons";
import { downloadInvoiceBlob } from "@/utils/invoiceUtils";

// Shows the stored PDF of an already created invoice
function InvoiceFilePreview({ preview, onClose }) {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!preview?.file) return;
    const objectUrl = URL.createObjectURL(
      new Blob([preview.file], { type: "application/pdf" }),
    );
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [preview]);

  if (!preview) return null;

  return (
    <EditModelBox
      isOpen
      size="large"
      label={`Invoice ${preview.invoice_id}`}
      handleCancel={onClose}
    >
      <div className="flex h-[80vh] flex-col gap-3">
        <div className="flex justify-end">
          <Button
            icon={Download}
            onClick={() =>
              downloadInvoiceBlob(preview.file, preview.invoice_id)
            }
          >
            Download PDF
          </Button>
        </div>
        {url && (
          <iframe
            src={url}
            title={`Invoice ${preview.invoice_id}`}
            className="border-border w-full flex-1 rounded-lg border"
          />
        )}
      </div>
    </EditModelBox>
  );
}

export default InvoiceFilePreview;
