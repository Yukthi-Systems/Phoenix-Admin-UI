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

import { ListEditorEmail } from "@/pages/mailbox/add/ListEditors";
import { MailboxMultiSelectField } from "@/components/common/MailboxMultiSelectField";
import InfoBox from "@/components/common/InfoBox";
import { InfoTooltip } from "@/components/common/InfoTooltip";
import { Switch } from "@/components/common/Switch";
import React from "react";

// Field label with an "(optional)" marker and a help tooltip
function FieldLabel({ text, optional = false, help }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {text}
      {optional && (
        <span className="text-xs font-normal text-muted-foreground">
          (optional)
        </span>
      )}
      {help && <InfoTooltip text={help} />}
    </span>
  );
}

function MailInfoStep({
  control,
  watch,
  domain_name,
  forwardToEmails,
  setForwardToEmails,
  fromEmails,
  setFromEmails,
  subjectContains,
  setSubjectContains,
}) {
  return (
    <div className="space-y-8">
      <InfoBox
        title="How forwarding works"
        description="Mail received by any mailbox that uses this policy is copied to every address under 'Forward to'. Use the sender and subject filters to forward only some of that mail - leave a filter empty and it matches all mail."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <MailboxMultiSelectField
          label={
            <FieldLabel
              text="Forward to"
              help="Where matching mail is sent. Pick a mailbox of this domain or type any email address. Every address listed receives its own copy - there is no primary or secondary recipient."
            />
          }
          domainName={domain_name}
          value={forwardToEmails}
          onChange={setForwardToEmails}
          placeholder="Select a mailbox or type an email..."
        />
        <ListEditorEmail
          placeholder="sender@example.com"
          label={
            <FieldLabel
              text="Only forward mail from these senders"
              optional
              help="Sender filter. Only mail sent FROM one of these addresses is forwarded. This is not the mailbox being forwarded - that is set by assigning this policy to a mailbox. Leave empty to forward mail from any sender."
            />
          }
          list={fromEmails}
          setList={setFromEmails}
          type="email"
          emptyHint="No sender filter - mail from any sender will be forwarded"
        />
      </div>

      <ListEditorEmail
        placeholder="e.g. Invoice, Urgent"
        label={
          <FieldLabel
            text="Only forward mail whose subject contains"
            optional
            help="Subject filter. Mail is forwarded only if its subject contains one of these words or phrases. Leave empty to forward mail with any subject."
          />
        }
        list={subjectContains}
        setList={setSubjectContains}
        type="text"
        emptyHint="No subject filter - mail with any subject will be forwarded"
      />

      <div className="rounded-lg border border-border bg-card p-4">
        <Switch
          control={control}
          name="keep_original_copy"
          trueLabel={
            <FieldLabel
              text="Keep a copy in the original mailbox"
              help="On: matching mail is forwarded AND stays in the mailbox it was sent to. Off: matching mail is only forwarded - it is not kept in the original mailbox."
            />
          }
          trueSublabel="Matching mail is forwarded and also stays in the original mailbox."
          falseLabel={
            <FieldLabel
              text="Don't keep a copy in the original mailbox"
              help="On: matching mail is forwarded AND stays in the mailbox it was sent to. Off: matching mail is only forwarded - it is not kept in the original mailbox."
            />
          }
          falseSublabel="Matching mail is only forwarded - the original mailbox will not keep it."
        />
      </div>
    </div>
  );
}

export default MailInfoStep;
