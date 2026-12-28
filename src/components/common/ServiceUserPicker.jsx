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

import React, { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import EditModelBox from "@/components/common/EditModelBox";
import { Button } from "@/components/common/Buttons";
import { getIdentities } from "@/api/identities";
import { runInBatches } from "@/utils/batchUtils";

const PAGE_SIZE = 200;

const checkboxClass =
  "text-primary bg-background border-border focus:ring-primary h-4 w-4 rounded focus:ring-2 disabled:cursor-not-allowed disabled:opacity-40";

// Every identity of the domain (the list endpoint is paginated)
async function fetchAllIdentities(domainName) {
  const all = [];
  for (let page = 1; ; page++) {
    const res = await getIdentities(domainName, page, PAGE_SIZE);
    const { identities = [], total_count = 0 } = res?.data || {};
    all.push(...identities);
    if (identities.length === 0 || all.length >= total_count) break;
  }
  return all;
}

// Every user that already has the service (also paginated)
async function fetchAllExistingEmails(fetchPage) {
  const emails = new Set();
  for (let page = 1; ; page++) {
    const res = await fetchPage(page, PAGE_SIZE);
    const rows = res?.data?.data ?? [];
    const totalPages = res?.data?.total_pages ?? 1;
    rows.forEach((row) => row?.email && emails.add(row.email.toLowerCase()));
    if (rows.length === 0 || page >= totalPages) break;
  }
  return emails;
}

/**
 * Checkbox list for giving many identities of a domain access to a service
 * (Chat, Tasks & Calendar) at once.
 *
 * @param serviceName      Shown in labels, e.g. "Chat"
 * @param queryKey         Unique key for the service, e.g. "chat"
 * @param fetchExistingPage (page, size) => list response of users that
 *                         already have the service ({ data: { data, total_pages } })
 * @param enableUser       (email) => Promise, enables the service for one user
 * @param onEnabled        Called after a run in which at least one user was enabled
 * @param extraFields      Optional inputs shown above the list (e.g. Files quota)
 * @param getBlockReason   Optional (selectedCount) => string | null; a string
 *                         disables Enable and is shown next to the button
 */
export default function ServiceUserPicker({
  isOpen,
  onClose,
  domainName,
  serviceName,
  queryKey,
  fetchExistingPage,
  enableUser,
  onEnabled = () => {},
  extraFields = null,
  getBlockReason = () => null,
}) {
  const [search, setSearch] = useState("");
  const [hideExisting, setHideExisting] = useState(true);
  const [selected, setSelected] = useState(() => new Set());
  const [errors, setErrors] = useState({}); // email -> message
  const [justEnabled, setJustEnabled] = useState(() => new Set());
  const [progress, setProgress] = useState(null); // { done, total }
  const isRunning = !!progress;

  const enabledQuery = isOpen && !!domainName;

  const identitiesQuery = useQuery({
    queryKey: ["service_picker_identities", domainName],
    queryFn: () => fetchAllIdentities(domainName),
    enabled: enabledQuery,
    staleTime: 0,
  });

  const existingQuery = useQuery({
    queryKey: ["service_picker_existing", queryKey, domainName],
    queryFn: () => fetchAllExistingEmails(fetchExistingPage),
    enabled: enabledQuery,
    staleTime: 0,
  });

  // Fresh state every time the dialog opens
  useEffect(() => {
    if (isOpen) {
      setSearch("");
      setHideExisting(true);
      setSelected(new Set());
      setErrors({});
      setJustEnabled(new Set());
      setProgress(null);
    }
  }, [isOpen, domainName]);

  const isLoading = identitiesQuery.isLoading || existingQuery.isLoading;
  const loadError = identitiesQuery.error || existingQuery.error;

  const rows = useMemo(() => {
    const existing = existingQuery.data || new Set();
    return (identitiesQuery.data || [])
      .map((identity) => {
        const email = identity.email;
        const key = email.toLowerCase();
        const hasService = existing.has(key) || justEnabled.has(key);
        const isDisabled = identity.is_enabled === false;
        return {
          email,
          hasService,
          isDisabled,
          selectable: !hasService && !isDisabled,
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  }, [identitiesQuery.data, existingQuery.data, justEnabled]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      withService: rows.filter((r) => r.hasService).length,
      available: rows.filter((r) => r.selectable).length,
    }),
    [rows],
  );

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!hideExisting || !r.hasService) &&
        (!q || r.email.toLowerCase().includes(q)),
    );
  }, [rows, search, hideExisting]);

  const visibleSelectable = visibleRows.filter((r) => r.selectable);
  const visibleSelectedCount = visibleSelectable.filter((r) =>
    selected.has(r.email),
  ).length;
  const allVisibleSelected =
    visibleSelectable.length > 0 &&
    visibleSelectedCount === visibleSelectable.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  const toggleOne = (email) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleSelectable.forEach((r) => next.delete(r.email));
      } else {
        visibleSelectable.forEach((r) => next.add(r.email));
      }
      return next;
    });
  };

  const handleEnable = async () => {
    const emails = [...selected];
    if (emails.length === 0) return;

    setErrors({});
    setProgress({ done: 0, total: emails.length });
    const results = await runInBatches(emails, async (email) => {
      try {
        await enableUser(email);
      } finally {
        setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
    });
    setProgress(null);

    const ok = results.filter((r) => r.ok).map((r) => r.item);
    const failed = results.filter((r) => !r.ok);

    if (ok.length > 0) {
      setJustEnabled((prev) => {
        const next = new Set(prev);
        ok.forEach((email) => next.add(email.toLowerCase()));
        return next;
      });
      onEnabled(ok.length, failed.length);
    }

    // Keep only the failures ticked, with their error shown on the row
    setSelected(new Set(failed.map((r) => r.item)));
    setErrors(
      Object.fromEntries(
        failed.map((r) => [
          r.item,
          r.error?.response?.data?.message ||
            r.error?.message ||
            "Unknown error",
        ]),
      ),
    );

    if (failed.length === 0) onClose();
  };

  const failedCount = Object.keys(errors).length;
  const blockReason = selected.size > 0 ? getBlockReason(selected.size) : null;

  return (
    <EditModelBox
      isOpen={isOpen}
      handleCancel={() => !isRunning && onClose()}
      label={`Add ${serviceName} Users`}
      outsideClick={false}
    >
      {/* p-1: room for the Button hover scale so it never triggers a scrollbar */}
      <div className="flex w-[min(720px,85vw)] flex-col gap-3 p-1 text-left">
        <p className="text-sm text-muted-foreground">
          Tick the identities of{" "}
          <span className="font-medium text-foreground">{domainName}</span> that
          should get {serviceName}, then click Enable.
        </p>

        {/* Search + filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by email..."
              disabled={isRunning}
              className="w-full rounded-md border border-border bg-background py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={hideExisting}
              onChange={(e) => setHideExisting(e.target.checked)}
              className={checkboxClass}
            />
            Hide users who already have {serviceName}
          </label>
        </div>

        {extraFields}

        {!isLoading && !loadError && (
          <p className="text-xs text-muted-foreground">
            {counts.total} identities · {counts.withService} already have{" "}
            {serviceName} · {counts.available} can be added
          </p>
        )}

        {/* List */}
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="flex items-center gap-3 border-b border-border bg-muted/40 px-4 py-2.5">
            <input
              type="checkbox"
              aria-label="Select all shown"
              checked={allVisibleSelected}
              ref={(el) => {
                if (el) el.indeterminate = someVisibleSelected;
              }}
              onChange={toggleAllVisible}
              disabled={isRunning || visibleSelectable.length === 0}
              className={checkboxClass}
            />
            <span className="text-sm font-medium text-foreground">
              Select all shown ({visibleSelectable.length})
            </span>
          </div>

          <div className="max-h-[45vh] min-h-[160px] overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading identities...
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center gap-2 py-10 text-sm text-destructive">
                <AlertCircle className="h-5 w-5" />
                {loadError.message || "Failed to load identities"}
                <button
                  type="button"
                  className="text-xs text-primary underline"
                  onClick={() => {
                    identitiesQuery.refetch();
                    existingQuery.refetch();
                  }}
                >
                  Try again
                </button>
              </div>
            ) : visibleRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                {search
                  ? "No identities match your search"
                  : counts.total === 0
                    ? "This domain has no identities"
                    : `Every identity already has ${serviceName}`}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {visibleRows.map((row) => (
                  <li key={row.email}>
                    <label
                      className={`flex items-center gap-3 px-4 py-2.5 text-sm ${
                        row.selectable && !isRunning
                          ? "cursor-pointer hover:bg-muted/40"
                          : "cursor-default"
                      } ${selected.has(row.email) ? "bg-primary/5" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={row.hasService || selected.has(row.email)}
                        disabled={!row.selectable || isRunning}
                        onChange={() => toggleOne(row.email)}
                        className={checkboxClass}
                      />
                      <span
                        className={`min-w-0 flex-1 break-all ${
                          row.selectable
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }`}
                      >
                        {row.email}
                        {errors[row.email] && (
                          <span className="block text-xs text-destructive">
                            {errors[row.email]}
                          </span>
                        )}
                      </span>
                      {row.hasService && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs text-success">
                          <CheckCircle2 className="h-3 w-3" />
                          Has {serviceName}
                        </span>
                      )}
                      {row.isDisabled && !row.hasService && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          Identity disabled
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {blockReason && !isRunning && (
          <p className="text-sm text-destructive">{blockReason}</p>
        )}

        {failedCount > 0 && !isRunning && (
          <p className="text-sm text-destructive">
            {failedCount} could not be enabled - they are still ticked so you
            can retry.
          </p>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span>
              <span className="font-semibold text-foreground">
                {selected.size}
              </span>{" "}
              selected
            </span>
            {selected.size > 0 && !isRunning && (
              <button
                type="button"
                onClick={() => {
                  setSelected(new Set());
                  setErrors({});
                }}
                className="text-xs text-primary hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose} disabled={isRunning}>
              Cancel
            </Button>
            <Button
              onClick={handleEnable}
              disabled={selected.size === 0 || isRunning || !!blockReason}
            >
              {isRunning
                ? `Enabling ${progress.done}/${progress.total}...`
                : `Enable ${serviceName} for ${selected.size} user${
                    selected.size === 1 ? "" : "s"
                  }`}
            </Button>
          </div>
        </div>
      </div>
    </EditModelBox>
  );
}
