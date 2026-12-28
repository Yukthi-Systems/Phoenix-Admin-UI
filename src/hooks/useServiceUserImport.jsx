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

import React, { useCallback, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import BulkImportModal from "@/components/common/BulkImport";
import { useBulkImport } from "@/hooks/useImport";
import { ImportActionLog } from "@/utils/importActionLog";
import { buildServiceUserImportFields } from "@/constants/serviceUserImport";

const NO_EXTRA_PARAMS = {};

/**
 * CSV / Excel bulk import for a service's users page (Chat, Tasks & Calendar,
 * Files): one row per email of the selected domain, created one by one
 * through the same endpoint the "Add users" dialog uses.
 *
 * @param serviceName     Shown to the user, e.g. "Chat"
 * @param entityName      Singular noun for toasts, e.g. "chat user"
 * @param domainName      Selected domain; every row must belong to it
 * @param withFileOptions Adds the Files-only Quota / Enable User columns
 * @param createOne       (row) => Promise; row has `email` (+ file options)
 * @param invalidateKey   React Query key to refresh the users table
 */
export function useServiceUserImport({
  serviceName,
  entityName,
  domainName,
  withFileOptions = false,
  createOne,
  invalidateKey,
}) {
  const queryClient = useQueryClient();

  // Keep the create function stable for the import config
  const createRef = useRef(createOne);
  createRef.current = createOne;
  const createFunction = useCallback((row) => createRef.current(row), []);

  const fields = useMemo(
    () => buildServiceUserImportFields(domainName, { withFileOptions }),
    [domainName, withFileOptions],
  );

  const {
    isImportModalOpen,
    importConfig,
    handleImport,
    handleImportModalClose,
    handleImportComplete,
    isImportAvailable,
  } = useBulkImport(entityName, createFunction, NO_EXTRA_PARAMS, fields);

  const config = useMemo(
    () =>
      importConfig && {
        ...importConfig,
        sampleFilename: `${entityName.replace(/\s+/g, "_")}s_${domainName}_import_sample`,
      },
    [importConfig, entityName, domainName],
  );

  const handleComplete = (results) => {
    handleImportComplete(results);
    const slug = entityName.replace(/\s+/g, "_");
    ImportActionLog({
      values: {
        action_type: `import_${slug}s`,
        message: `Enabled ${serviceName} for users of ${domainName} via bulk import`,
        payload: {
          domain_name: domainName,
          total: results.total,
          total_imported: results.successful?.length || 0,
          total_failed: results.failed?.length || 0,
        },
      },
    });
    queryClient.invalidateQueries({ queryKey: [invalidateKey] });
  };

  const importModal = (
    <BulkImportModal
      isOpen={isImportModalOpen}
      onClose={handleImportModalClose}
      importConfig={config}
      title={`Import ${serviceName} Users`}
      description={`Upload a CSV or Excel file with one email per row to give those users of ${domainName} access to ${serviceName}. Download the sample to see the columns.`}
      onComplete={handleComplete}
    />
  );

  return { openImport: handleImport, isImportAvailable, importModal };
}

export default useServiceUserImport;
