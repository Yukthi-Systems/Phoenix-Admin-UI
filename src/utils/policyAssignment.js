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

import { getMailbox, editMailbox } from "@/api/mailbox";
import { getIdentity, updateIdentity } from "@/api/identities";
import { getGeneralPolicy } from "@/api/generalpolicy";
import { getForwardingPolicy } from "@/api/forwardingPolicy";
import { getDistributionPolicy } from "@/api/distributionPolicy";
import { getRestrictionPolicy } from "@/api/restrictionpolicy";

const LOOKUP_PAGE_SIZE = 100;
const LINK_BATCH_SIZE = 5;

const listWith =
  (fetcher) =>
  async ({ organization_id, domain_name, query }) => {
    const res = await fetcher({
      organization_id,
      domain_name,
      page: 1,
      pageSize: LOOKUP_PAGE_SIZE,
      query,
    });
    return res?.entries ?? [];
  };

/**
 * What each policy type can be linked to.
 * - target: the kind of record that stores the link
 * - field: the column on that record holding the policy ID
 * - conflictField: a field that must be empty for the link to be allowed
 * - list: finds policies by name (the create APIs don't return the new ID)
 */
export const POLICY_ASSIGNMENT = {
  general: {
    target: "mailbox",
    field: "general_policy_id",
    label: "general policy",
    list: listWith(getGeneralPolicy),
  },
  forwarding: {
    target: "mailbox",
    field: "forwarding_policy_id",
    label: "forwarding policy",
    conflictField: "distribution_policy_id",
    conflictLabel: "distribution policy",
    list: listWith(getForwardingPolicy),
  },
  distribution: {
    target: "mailbox",
    field: "distribution_policy_id",
    label: "distribution policy",
    conflictField: "forwarding_policy_id",
    conflictLabel: "forwarding policy",
    list: listWith(getDistributionPolicy),
  },
  restriction: {
    target: "identity",
    field: "restriction_policy_id",
    label: "restriction policy",
    list: listWith(getRestrictionPolicy),
  },
};

// Permissions needed to read and update each kind of record.
export const TARGET_PERMISSIONS = {
  mailbox: ["mailbox:view", "mailbox:edit", "domain:view"],
  identity: ["identity:view", "identity:edit", "domain:view"],
};

/** IDs of the policies whose name is exactly `policy_name`, newest first. */
export const findPolicyIdsByName = async (
  type,
  { organization_id, domain_name, policy_name },
) => {
  const name = policy_name.trim();
  const entries = await POLICY_ASSIGNMENT[type].list({
    organization_id,
    domain_name,
    query: name,
  });
  return entries
    .filter((entry) => entry.policy_name === name)
    .map((entry) => entry.policy_id);
};

const splitEmail = (email) => {
  const at = email.lastIndexOf("@");
  return [email.slice(0, at), email.slice(at + 1)];
};

// The update APIs below overwrite the whole record, so each linker reads the
// current values and sends them all back with only the policy ID changed.

const linkMailbox = async (config, policyId, email) => {
  const [email_prefix, domain_name] = splitEmail(email);
  const mailbox = (await getMailbox(domain_name, email_prefix))
    ?.mailbox_details;
  if (!mailbox) throw new Error("Mailbox details not found");
  if (mailbox[config.field] === policyId) return;
  if (config.conflictField && mailbox[config.conflictField]) {
    throw new Error(`already uses a ${config.conflictLabel}`);
  }

  await editMailbox(domain_name, email_prefix, {
    general_policy_id: mailbox.general_policy_id || null,
    forwarding_policy_id: mailbox.forwarding_policy_id || null,
    distribution_policy_id: mailbox.distribution_policy_id || null,
    [config.field]: policyId,
  });
};

const linkIdentity = async (config, policyId, email) => {
  const [email_prefix, email_domain] = splitEmail(email);
  const identity = (await getIdentity(email_domain, email_prefix))?.data;
  if (!identity) throw new Error("Identity details not found");
  if (identity[config.field] === policyId) return;

  await updateIdentity({
    email_prefix,
    email_domain,
    first_name: identity.first_name || "",
    last_name: identity.last_name || "",
    employee_id: identity.employee_id || null,
    primary_phone_number: identity.primary_phone || "",
    secondary_email: identity.secondary_email || "",
    // Required by the form model but ignored by this endpoint.
    base64_password: "",
    is_enabled: identity.is_enabled,
    is_app_2fa_enabled: identity.is_app_2fa_enabled,
    is_sms_2fa_enabled: identity.is_sms_2fa_enabled,
    is_email_2fa_enabled: identity.is_email_2fa_enabled,
    department_id: identity.department_id || null,
    [config.field]: policyId,
  });
};

const LINKERS = {
  mailbox: linkMailbox,
  identity: linkIdentity,
};

/**
 * Link a policy to every target. One failure doesn't stop the others.
 * @returns {Promise<{linked: string[], failed: {target: string, reason: string}[]}>}
 */
export const linkPolicyToTargets = async (type, { policyId, targets }) => {
  const config = POLICY_ASSIGNMENT[type];
  const linker = LINKERS[config.target];
  const linked = [];
  const failed = [];

  for (let i = 0; i < targets.length; i += LINK_BATCH_SIZE) {
    const batch = targets.slice(i, i + LINK_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((target) => linker(config, policyId, target)),
    );
    results.forEach((result, index) => {
      if (result.status === "fulfilled") linked.push(batch[index]);
      else
        failed.push({
          target: batch[index],
          reason: result.reason?.message || "Unknown error",
        });
    });
  }

  return { linked, failed };
};
