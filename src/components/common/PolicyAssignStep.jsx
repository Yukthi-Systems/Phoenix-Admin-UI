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

import { useAtomValue } from "jotai";
import { Controller } from "react-hook-form";
import InfoBox from "@/components/common/InfoBox";
import { DomainInfiniteSelectField } from "@/components/common/infiniteSelectors/DomainInfiniteSelectionField";
import MultiSelectPicker, {
  SelectedItems,
} from "@/components/common/MultiSelectPicker";
import { getIdentities } from "@/api/identities";
import { getMailboxes } from "@/api/mailbox";
import { userInfoAtom } from "@/store/userInfo";
import { userProfileAtom } from "@/store/userProfile";
import {
  POLICY_ASSIGNMENT,
  TARGET_PERMISSIONS,
} from "@/utils/policyAssignment";

const PAGE_SIZE = 100;

const fetchMailboxPage = (domain_name) => async (page, query) => {
  const res = await getMailboxes(domain_name, page, PAGE_SIZE, query);
  return {
    items: (res?.mailboxes ?? []).map((m) => ({ value: m.email })),
    totalPages: res?.total_pages ?? 1,
  };
};

const fetchIdentityPage = (domain_name) => async (page, query) => {
  const res = await getIdentities(domain_name, page, PAGE_SIZE, query);
  return {
    items: (res?.data?.identities ?? []).map((i) => ({
      value: i.email,
      isDisabled: !i.is_enabled,
    })),
    totalPages: Math.ceil((res?.data?.total_count ?? 0) / PAGE_SIZE) || 1,
  };
};

const TARGET_TEXT = {
  mailbox: { title: "Assign to Mailboxes", plural: "mailboxes" },
  identity: { title: "Assign to Identities", plural: "identities" },
};

/** Optional step of the policy create/edit forms: pick what to link it to. */
const PolicyAssignStep = ({ assignment, domain_name }) => {
  const { organization_id } = useAtomValue(userInfoAtom);
  const { permissions = [] } = useAtomValue(userProfileAtom) || {};
  const { target, label, control, identityDomain } = assignment;
  const { title, plural } = TARGET_TEXT[target];
  const canAssign = TARGET_PERMISSIONS[target].every((p) =>
    permissions.includes(p),
  );

  return (
    <div className="space-y-6">
      <div className="text-left">
        <h3 className="text-foreground text-lg font-semibold">
          {title} (Optional)
        </h3>
        <p className="text-muted-foreground mt-1 text-sm">
          The policy is saved first, then assigned to {plural} you select here.
          Leave this empty to skip it.
        </p>
      </div>

      {!canAssign ? (
        <InfoBox
          title="Not available"
          description={`You don't have permission to edit ${plural}, so this step will be skipped.`}
        />
      ) : (
        <>
          <InfoBox
            title="Existing policies"
            description={`Any ${label} already assigned to the selected ${plural} will be replaced.${
              POLICY_ASSIGNMENT[assignment.type].conflictLabel
                ? ` Mailboxes that use a ${POLICY_ASSIGNMENT[assignment.type].conflictLabel} are skipped, because the two cannot be combined.`
                : ""
            }`}
          />

          {target === "mailbox" && (
            <Controller
              name="targets"
              control={control}
              render={({ field }) => (
                <MultiSelectPicker
                  label="Mailboxes"
                  value={field.value}
                  onChange={field.onChange}
                  sourceKey={["mailbox", domain_name]}
                  fetchPage={fetchMailboxPage(domain_name)}
                  enabled={!!domain_name}
                />
              )}
            />
          )}

          {target === "identity" && (
            <div className="space-y-6">
              <DomainInfiniteSelectField
                control={control}
                name="identity_domain"
                label="Domain"
                url={`/domain/list/${organization_id}`}
                placeholder="Select a domain to list its identities..."
                required={false}
              />
              <Controller
                name="targets"
                control={control}
                render={({ field }) => (
                  <MultiSelectPicker
                    // Start with an empty search for each domain.
                    key={identityDomain || ""}
                    label="Identities"
                    value={field.value}
                    onChange={field.onChange}
                    sourceKey={["identity", identityDomain]}
                    fetchPage={fetchIdentityPage(identityDomain)}
                    enabled={!!identityDomain}
                    disabledText="Select a domain to list its identities."
                  />
                )}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};

/** What will be linked, shown under the preview of the create forms. */
export const PolicyAssignSummary = ({ assignment }) => (
  <div className="space-y-2 text-left">
    <h4 className="text-foreground text-sm font-semibold">
      {TARGET_TEXT[assignment.target].title}
    </h4>
    {assignment.targets.length > 0 ? (
      <SelectedItems items={assignment.targets} />
    ) : (
      <p className="text-muted-foreground text-sm">
        Nothing selected. The policy will be created without assigning it.
      </p>
    )}
  </div>
);

export default PolicyAssignStep;
