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

import { useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { userInfoAtom } from "@/store/userInfo";
import { useToastify } from "@/hooks/useToastify";
import {
  POLICY_ASSIGNMENT,
  findPolicyIdsByName,
  linkPolicyToTargets,
} from "@/utils/policyAssignment";

const MAX_FAILURES_SHOWN = 5;

const TARGET_QUERY_KEYS = [
  "mailboxes",
  "mailbox",
  "identities",
  "identity",
  "full_identity_info_by_admin",
];

/**
 * State and actions for the optional "Assign" step of the policy forms.
 * Selecting nothing makes every action here a no-op.
 *
 * Create: `await prepareCreate()` -> create the policy -> `await linkCreated()`
 * Edit:   save the policy -> `await link(policyId)`
 *
 * @param {string} type - A key of POLICY_ASSIGNMENT
 */
export const usePolicyAssignment = (type) => {
  const { target, label } = POLICY_ASSIGNMENT[type];
  const { organization_id } = useAtomValue(userInfoAtom);
  const queryClient = useQueryClient();
  const toast = useToastify();
  const [isBusy, setIsBusy] = useState(false);
  const existingIdsRef = useRef([]);

  // Kept apart from the policy's own form so none of this reaches its payload.
  const { control, watch, getValues } = useForm({
    defaultValues: { targets: [], identity_domain: null },
  });

  const link = async (policyId) => {
    const targets = getValues("targets");
    if (targets.length === 0) return;

    setIsBusy(true);
    try {
      const { linked, failed } = await linkPolicyToTargets(type, {
        policyId,
        targets,
      });

      if (linked.length > 0) {
        toast(
          "success",
          `Policy assigned to ${linked.length === 1 ? linked[0] : `${linked.length} items`}`,
        );
      }
      if (failed.length > 0) {
        const shown = failed
          .slice(0, MAX_FAILURES_SHOWN)
          .map((f) => `${f.target} (${f.reason})`)
          .join(", ");
        const more =
          failed.length > MAX_FAILURES_SHOWN
            ? ` and ${failed.length - MAX_FAILURES_SHOWN} more`
            : "";
        toast(
          "error",
          `Policy was saved, but not assigned to: ${shown}${more}`,
        );
      }
    } finally {
      TARGET_QUERY_KEYS.forEach((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      );
      setIsBusy(false);
    }
  };

  /**
   * Remember which policies already have this name, so the new one can be told
   * apart afterwards. Returns false if that failed: nothing was created yet.
   */
  const prepareCreate = async ({ domain_name, policy_name }) => {
    existingIdsRef.current = [];
    if (getValues("targets").length === 0) return true;

    setIsBusy(true);
    try {
      existingIdsRef.current = await findPolicyIdsByName(type, {
        organization_id,
        domain_name,
        policy_name,
      });
      return true;
    } catch (error) {
      toast(
        "error",
        `Policy was not created, please try again: ${error.message}`,
      );
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const linkCreated = async ({ domain_name, policy_name }) => {
    if (getValues("targets").length === 0) return;

    setIsBusy(true);
    try {
      const ids = await findPolicyIdsByName(type, {
        organization_id,
        domain_name,
        policy_name,
      });
      const newIds = ids.filter((id) => !existingIdsRef.current.includes(id));
      // More than one means someone else created the same name just now.
      if (newIds.length !== 1) throw new Error("new policy not identified");
      await link(newIds[0]);
    } catch (error) {
      toast(
        "error",
        `Policy was created, but not assigned: ${error.message}. Edit the policy to assign it.`,
      );
    } finally {
      setIsBusy(false);
    }
  };

  return {
    type,
    target,
    label,
    control,
    targets: watch("targets"),
    identityDomain: watch("identity_domain"),
    isBusy,
    prepareCreate,
    linkCreated,
    link,
  };
};

export default usePolicyAssignment;
