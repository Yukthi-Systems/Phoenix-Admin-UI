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

import { Controller } from "react-hook-form";
import { MailboxMultiSelectField } from "@/components/common/MailboxMultiSelectField";

/**
 * Domain form section for save_email_copy_to_ids. Pass `domainName` only for
 * a domain that already exists: it is used to list the domain's mailboxes.
 */
const SaveEmailCopySection = ({ control, errors, domainName }) => (
  <fieldset className="border-border rounded-md border p-6">
    <legend className="text-foreground text-left text-base font-medium">
      Save Email Copy
    </legend>
    <p className="text-muted-foreground mb-4 text-left text-sm">
      A copy of every incoming, outgoing and internal email of this domain is
      saved to each address below. Leave empty to save no copies.
    </p>
    <Controller
      control={control}
      name="save_email_copy_to_ids"
      render={({ field }) => (
        <MailboxMultiSelectField
          label="Save Copies To (optional)"
          name="save_email_copy_to_ids"
          domainName={domainName}
          value={field.value || []}
          onChange={field.onChange}
          errors={errors}
          placeholder={
            domainName
              ? "Select a mailbox or type an email..."
              : "Type an email and press Enter..."
          }
        />
      )}
    />
  </fieldset>
);

export default SaveEmailCopySection;
