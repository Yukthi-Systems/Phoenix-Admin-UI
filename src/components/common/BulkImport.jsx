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

import { useState, useRef, useCallback, useMemo } from "react";
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle,
  Clock,
  FileX,
  FileText,
  Maximize2,
  Minimize2,
  Eye,
  Columns,
  Copy,
  Check,
} from "lucide-react";
import {
  verifyImportFile,
  downloadVerificationReport,
  toSkippedResults,
  bulkCreateItems,
  bulkUpdateItems,
  generateSampleFile,
  getRowIdentifier,
  downloadImportResults,
  buildResultsSummaryText,
  SENSITIVE_FIELD_PATTERN,
} from "@/utils/importUtils";

const BulkImportModal = ({
  isOpen,
  onClose,
  importConfig,
  // "create" adds new items from the file; "edit" matches each row back to
  // an existing record (via importConfig.matchKey) and updates it instead -
  // see useBulkEdit in hooks/useImport.js.
  mode = "create",
  // Edit mode normally replaces "Download Sample" with "export your current
  // data first". Set this for edit flows whose file can't come from Export
  // (e.g. identity bulk password update - passwords are never exported), so
  // the user gets a blank template of the edit columns instead.
  editSampleDownload = false,
  title,
  description,
  onComplete,
}) => {
  const isEditMode = mode === "edit";
  const showExportStep = isEditMode && !editSampleDownload;
  const displayTitle = title ?? (isEditMode ? "Bulk Edit" : "Bulk Import");
  const displayDescription =
    description ??
    (isEditMode
      ? "Upload a previously exported file with your edits to update multiple items at once."
      : "Upload a CSV or Excel file to create multiple items at once.");
  const matchKeyLabel = isEditMode
    ? importConfig?.fieldMapping?.find((f) => f.key === importConfig?.matchKey)
        ?.header || importConfig?.matchKey
    : null;
  // editOnly fields (e.g. a record's own *_id, used as the bulk-edit
  // matchKey) only make sense once a record already exists - the backend
  // generates them, they're never user-entered. Keep them for edit (where
  // one of them IS the matchKey); strip them for create so they're never
  // parsed, previewed, or downloadable as part of the sample template.
  // createOnly is the mirror image (e.g. identity's password - required to
  // create, but never exportable and never sent by bulk edit, which sets it
  // via a fixed sentinel instead - see handleBulkEditIdentity in
  // identity/list/index.jsx): strip it for edit so a required-but-absent
  // column doesn't fail validation before that sentinel is ever reached.
  const effectiveFieldMapping = importConfig?.fieldMapping?.filter((field) => {
    if (field.editOnly && !isEditMode) return false;
    if (field.createOnly && isEditMode) return false;
    return true;
  });
  const [importStatus, setImportStatus] = useState("idle");
  const [progress, setProgress] = useState({});
  const [error, setError] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [processedData, setProcessedData] = useState([]);
  const [results, setResults] = useState(null);
  // Result of verifying the file: { total, valid, invalid } - see
  // verifyImportFile. Only `valid` rows are ever sent to the backend.
  const [verification, setVerification] = useState(null);

  // New state for full-screen data view
  const [isExpanded, setIsExpanded] = useState(false);
  const [resultsCopied, setResultsCopied] = useState(false);

  const fileInputRef = useRef(null);

  // Add abort controller refs for cancellation
  const processAbortController = useRef(null);
  const createAbortController = useRef(null);

  // Helper to reset all state to initial values
  const resetState = useCallback(() => {
    setImportStatus("idle");
    setProgress({});
    setError(null);
    setSelectedFile(null);
    setProcessedData([]);
    setResults(null);
    setVerification(null);
    setIsExpanded(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const handleClose = useCallback(() => {
    if (
      importStatus !== "processing" &&
      importStatus !== "creating" &&
      importStatus !== "updating"
    ) {
      resetState();
      onClose();
    }
  }, [importStatus, onClose, resetState]);

  const handleRemoveFile = useCallback(() => {
    resetState();
  }, [resetState]);

  const handleCancel = useCallback(() => {
    // Cancel ongoing operations
    if (processAbortController.current) {
      processAbortController.current.abort();
      processAbortController.current = null;
    }
    if (createAbortController.current) {
      createAbortController.current.abort();
      createAbortController.current = null;
    }

    setImportStatus("cancelled");
    setProgress({});
    setError("Operation cancelled by user");

    setTimeout(() => {
      setImportStatus("idle");
      setError(null);
    }, 2000);
  }, []);

  const handleFileSelect = useCallback((event) => {
    const file = event.target.files[0];
    if (file) {
      setImportStatus("idle");
      setProgress({});
      setError(null);
      setProcessedData([]);
      setResults(null);
      setVerification(null);
      setSelectedFile(file);
    }
  }, []);

  const handleDrop = useCallback((event) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) {
      setImportStatus("idle");
      setProgress({});
      setError(null);
      setProcessedData([]);
      setResults(null);
      setVerification(null);
      setSelectedFile(file);
    }
  }, []);

  const handleDragOver = useCallback((event) => {
    event.preventDefault();
  }, []);

  const handleProcessFile = async () => {
    if (!selectedFile || !importConfig) return;

    setImportStatus("processing");
    setError(null);

    processAbortController.current = new AbortController();

    try {
      // Columns that must not repeat within one file; in edit mode the
      // matchKey too (two rows editing the same record would clash).
      const uniqueKeys = effectiveFieldMapping
        .filter((field) => field.unique)
        .map((field) => field.key);
      if (
        isEditMode &&
        importConfig.matchKey &&
        !uniqueKeys.includes(importConfig.matchKey)
      ) {
        uniqueKeys.push(importConfig.matchKey);
      }

      const result = await verifyImportFile(
        selectedFile,
        effectiveFieldMapping,
        { uniqueKeys, requireAllColumns: isEditMode },
        (progressData) => {
          if (processAbortController.current?.signal.aborted) {
            throw new Error("Operation cancelled");
          }
          setProgress(progressData);
        },
        processAbortController.current.signal,
      );

      if (processAbortController.current?.signal.aborted) {
        return;
      }

      setVerification(result);
      setProcessedData(result.valid.map((row) => row.data));
      setImportStatus("ready");
      setProgress({ status: "ready", totalItems: result.valid.length });
    } catch (err) {
      if (err.name === "AbortError" || err.message === "Operation cancelled") {
        return;
      }
      setImportStatus("error");
      setError(err.message);
    } finally {
      processAbortController.current = null;
    }
  };

  const handleBulkCreate = async () => {
    if (!processedData.length || !importConfig) return;

    setImportStatus(isEditMode ? "updating" : "creating");
    setError(null);

    createAbortController.current = new AbortController();

    try {
      const runBulkAction = isEditMode ? bulkUpdateItems : bulkCreateItems;
      const results = await runBulkAction(
        processedData,
        importConfig.createFunction,
        (progressData) => {
          if (createAbortController.current?.signal.aborted) {
            throw new Error("Operation cancelled");
          }
          setProgress(progressData);
        },
        (itemResult) => {},
        createAbortController.current.signal,
      );

      if (createAbortController.current?.signal.aborted) {
        return;
      }

      // bulk*Items index by position in the valid list - point results back
      // at spreadsheet rows, and include rows skipped at verification.
      const validRows = verification?.valid || [];
      const toSheetIndex = (entry) => ({
        ...entry,
        index: (validRows[entry.index]?.rowNumber ?? entry.index + 2) - 1,
      });
      results.successful = results.successful.map(toSheetIndex);
      results.failed = results.failed.map(toSheetIndex);
      results.skipped = toSkippedResults(
        verification?.invalid || [],
        effectiveFieldMapping,
      );
      results.total = verification?.total ?? results.total;

      setResults(results);
      setImportStatus("success");
      setProgress({
        status: "complete",
        message: isEditMode
          ? `Update complete! ${results.successful.length} items updated successfully.`
          : `Import complete! ${results.successful.length} items created successfully.`,
        skipped: results.skipped.length,
        successful: results.successful.length,
        failed: results.failed.length,
        total: results.total,
      });

      onComplete?.(results);
    } catch (err) {
      if (err.name === "AbortError" || err.message === "Operation cancelled") {
        return;
      }
      setImportStatus("error");
      setError(err.message);
    } finally {
      createAbortController.current = null;
    }
  };

  const handleDownloadSample = useCallback(() => {
    if (!importConfig) return;
    generateSampleFile(
      importConfig.fieldMapping,
      "excel",
      importConfig.sampleFilename || "sample_import",
    );
  }, [importConfig]);

  const handleDownloadProblems = useCallback(() => {
    if (!verification?.invalid?.length) return;
    downloadVerificationReport(
      verification.invalid,
      effectiveFieldMapping,
      `${importConfig?.sampleFilename || "import"}_problems`,
    );
  }, [verification, effectiveFieldMapping, importConfig]);

  const handleDownloadResults = useCallback(() => {
    if (!results || !importConfig) return;
    downloadImportResults(
      results,
      effectiveFieldMapping,
      `${importConfig.sampleFilename || (isEditMode ? "update" : "import")}_results`,
    );
  }, [results, importConfig, effectiveFieldMapping, isEditMode]);

  const handleCopyResults = useCallback(async () => {
    if (!results || !importConfig) return;
    const summary = buildResultsSummaryText(
      results,
      effectiveFieldMapping,
      isEditMode ? "Update" : "Import",
    );
    try {
      await navigator.clipboard.writeText(summary);
      setResultsCopied(true);
      setTimeout(() => setResultsCopied(false), 2000);
    } catch (e) {
      setError("Unable to copy results to clipboard");
    }
  }, [results, importConfig, effectiveFieldMapping, isEditMode]);

  const toggleExpand = () => {
    if (processedData.length > 0) {
      setIsExpanded((prev) => !prev);
    }
  };

  const getStatusIcon = () => {
    switch (importStatus) {
      case "processing":
      case "creating":
      case "updating":
        return <Clock className="w-5 h-5 text-warning animate-spin" />;
      case "success":
        return <CheckCircle className="w-5 h-5 text-success" />;
      case "error":
      case "cancelled":
        return <AlertCircle className="w-5 h-5 text-destructive" />;
      case "ready":
        return <FileText className="w-5 h-5 text-primary" />;
      default:
        return <Upload className="w-5 h-5 text-primary" />;
    }
  };

  const getStatusMessage = () => {
    if (progress.message) return progress.message;

    switch (importStatus) {
      case "processing":
        return "Processing file...";
      case "creating":
        return "Creating items...";
      case "updating":
        return "Updating items...";
      case "success":
        return isEditMode
          ? "Update completed successfully!"
          : "Import completed successfully!";
      case "cancelled":
        return "Operation cancelled";
      case "error":
        return error || (isEditMode ? "Update failed" : "Import failed");
      case "ready":
        return isEditMode
          ? "File processed and ready to update"
          : "File processed and ready to import";
      default:
        return displayDescription;
    }
  };

  const isProcessing =
    importStatus === "processing" ||
    importStatus === "creating" ||
    importStatus === "updating";
  const canClose = !isProcessing;

  // -- Render Helpers --

  // Format cell data to handle objects, booleans, and nulls
  const formatCellData = (value) => {
    if (value === null || value === undefined) return "-";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (typeof value === "object") {
      try {
        // Pretty print objects/arrays slightly to make them readable in the table
        return JSON.stringify(value);
      } catch (e) {
        return "[Complex Data]";
      }
    }
    return String(value);
  };

  const PreviewTable = useMemo(() => {
    if (!processedData || processedData.length === 0) return null;

    // Get all unique keys from data for headers
    const headers = Array.from(
      new Set(processedData.flatMap((item) => Object.keys(item))),
    );
    // Never render password-like values (base64 is trivially reversible) -
    // same rule importUtils applies to failure labels and exported results.
    const isSensitive = (header) => SENSITIVE_FIELD_PATTERN.test(header);

    return (
      <div className="h-full flex flex-col bg-card">
        <div className="p-4 border-b border-border bg-muted/20">
          <h4 className="font-semibold flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4" />
            Data Preview
            <span className="text-xs font-normal text-muted-foreground ml-2">
              ({processedData.length} records)
            </span>
          </h4>
        </div>
        <div className="flex-1 overflow-auto p-0">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="text-xs text-muted-foreground uppercase bg-muted/50 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 border-b border-border font-medium w-16 bg-muted/50">
                  #
                </th>
                {headers.map((header) => (
                  <th
                    key={header}
                    className="px-4 py-3 border-b border-border font-medium whitespace-nowrap bg-muted/50"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {processedData.map((row, idx) => (
                <tr
                  key={idx}
                  className="bg-card hover:bg-muted/30 transition-colors"
                >
                  <td className="px-4 py-2 text-muted-foreground font-mono text-xs border-r border-border/50">
                    {idx + 1}
                  </td>
                  {headers.map((header) => (
                    <td
                      key={`${idx}-${header}`}
                      className="px-4 py-2 whitespace-nowrap max-w-[300px] overflow-hidden text-ellipsis"
                      title={
                        isSensitive(header)
                          ? undefined
                          : typeof row[header] === "object"
                            ? JSON.stringify(row[header], null, 2)
                            : String(row[header])
                      }
                    >
                      {isSensitive(header) && row[header]
                        ? "••••••••"
                        : formatCellData(row[header])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }, [processedData]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-4 text-center sm:p-0">
        {/* Backdrop */}
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-sm transition-opacity"
          onClick={canClose ? handleClose : undefined}
        />

        {/* Modal Container */}
        <div
          className={`relative transform overflow-hidden rounded-lg bg-card text-left shadow-xl transition-all border border-border flex flex-col
            ${
              isExpanded
                ? "w-[95vw] h-[90vh] max-w-none"
                : "sm:my-8 sm:w-full sm:max-w-2xl max-h-[85vh]"
            }`}
        >
          {/* Main Layout Grid */}
          <div
            className={`flex flex-1 overflow-hidden ${isExpanded ? "flex-row" : "flex-col"}`}
          >
            {/* LEFT PANEL: Data Table (Only visible when expanded) */}
            {isExpanded && (
              <div className="flex-[2] border-r border-border overflow-hidden min-w-0">
                {PreviewTable}
              </div>
            )}

            {/* RIGHT PANEL: Controls (Standard Modal Content) */}
            <div
              className={`flex flex-col flex-1 overflow-hidden ${isExpanded ? "min-w-[400px] max-w-[450px]" : ""}`}
            >
              {/* Header */}
              <div className="px-4 pt-5 pb-4 sm:p-6 sm:pb-0 flex-shrink-0">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    {getStatusIcon()}
                    <h3 className="text-lg font-semibold text-card-foreground">
                      {displayTitle}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Expand Toggle (Only if data exists) */}
                    {processedData.length > 0 && !isProcessing && (
                      <button
                        onClick={toggleExpand}
                        className="rounded-md p-2 text-muted-foreground hover:text-card-foreground hover:bg-muted transition-colors"
                        title={
                          isExpanded
                            ? "Exit Full Screen"
                            : "View Data Full Screen"
                        }
                      >
                        {isExpanded ? (
                          <Minimize2 className="w-4 h-4" />
                        ) : (
                          <Maximize2 className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    {canClose && (
                      <button
                        onClick={handleClose}
                        className="rounded-md p-2 text-muted-foreground hover:text-card-foreground hover:bg-muted transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Status Message */}
                <div className="text-center mb-6">
                  <p className="text-sm text-left text-muted-foreground break-words">
                    {getStatusMessage()}
                  </p>
                </div>
              </div>

              {/* Scrollable Content (Steps) */}
              <div className="flex-1 overflow-y-auto px-4 pb-4 sm:px-6">
                <div className="space-y-6">
                  {/* Step 1: Download Sample / Export First */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold flex-shrink-0">
                        1
                      </div>
                      <h4 className="font-medium text-card-foreground">
                        {showExportStep
                          ? "Export Your Current Data"
                          : "Download Sample File"}
                      </h4>
                    </div>
                    <div className="ml-8">
                      {showExportStep ? (
                        <p className="text-sm text-muted-foreground">
                          Use the{" "}
                          <span className="font-medium text-card-foreground">
                            Export
                          </span>{" "}
                          option to download your current data as a file, edit
                          the values you want to change
                          {matchKeyLabel ? (
                            <>
                              {" "}
                              (rows are matched to existing records by{" "}
                              <span className="font-medium text-card-foreground">
                                {matchKeyLabel}
                              </span>{" "}
                              - don't change that column)
                            </>
                          ) : null}
                          , then upload the edited file below.
                        </p>
                      ) : (
                        <>
                          <p className="text-sm text-muted-foreground mb-3">
                            Download the sample file to see the required format.
                            {isEditMode && matchKeyLabel ? (
                              <>
                                {" "}
                                Rows are matched to existing records by{" "}
                                <span className="font-medium text-card-foreground">
                                  {matchKeyLabel}
                                </span>
                                .
                              </>
                            ) : null}
                          </p>
                          <button
                            onClick={handleDownloadSample}
                            disabled={isProcessing}
                            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-muted text-muted-foreground rounded-md hover:bg-muted/80 hover:text-card-foreground transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <Download className="w-4 h-4" />
                            Download Sample Excel File
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Step 2: Upload File */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-6 h-6 rounded-full text-xs flex items-center justify-center font-bold flex-shrink-0 ${
                          selectedFile
                            ? "bg-success text-success-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        2
                      </div>
                      <h4 className="font-medium text-card-foreground">
                        Upload Your File
                      </h4>
                    </div>
                    <div className="ml-8">
                      {!selectedFile ? (
                        <div
                          onDrop={handleDrop}
                          onDragOver={handleDragOver}
                          className={`border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors ${isProcessing ? "pointer-events-none opacity-50" : ""}`}
                          onClick={() =>
                            !isProcessing && fileInputRef.current?.click()
                          }
                        >
                          <FileSpreadsheet className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                          <p className="text-sm text-muted-foreground mb-2">
                            Click to upload or drag & drop
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Supports .csv, .xlsx, .xls
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 p-3 bg-success/10 border border-success/20 rounded-lg overflow-hidden">
                          <FileText className="w-5 h-5 text-success flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-success truncate">
                              {selectedFile.name}
                            </p>
                            <p className="text-xs text-success/80">
                              {(selectedFile.size / 1024).toFixed(2)} KB
                            </p>
                          </div>
                          {!isProcessing && (
                            <button
                              onClick={handleRemoveFile}
                              className="p-1 text-success/60 hover:text-success transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.xlsx,.xls"
                        onChange={handleFileSelect}
                        className="hidden"
                        disabled={isProcessing}
                      />
                    </div>
                  </div>

                  {/* Step 3: Process & Import */}
                  {selectedFile && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-6 h-6 rounded-full text-xs flex items-center justify-center font-bold flex-shrink-0 ${
                            importStatus === "success"
                              ? "bg-success text-success-foreground"
                              : importStatus === "ready"
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          3
                        </div>
                        <h4 className="font-medium text-card-foreground">
                          {isEditMode ? "Process & Update" : "Process & Import"}
                        </h4>
                      </div>
                      <div className="ml-8">
                        {importStatus === "idle" && (
                          <button
                            onClick={handleProcessFile}
                            className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                            Verify File
                          </button>
                        )}

                        {importStatus === "ready" && verification && (
                          <div className="space-y-3">
                            {/* Verification summary */}
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="rounded-lg border border-border bg-muted/30 p-2">
                                <div className="text-lg font-bold text-card-foreground">
                                  {verification.total}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  Rows in file
                                </div>
                              </div>
                              <div className="rounded-lg border border-success/30 bg-success/10 p-2">
                                <div className="text-lg font-bold text-success">
                                  {verification.valid.length}
                                </div>
                                <div className="text-xs text-success/80">
                                  Will be {isEditMode ? "updated" : "created"}
                                </div>
                              </div>
                              <div
                                className={`rounded-lg border p-2 ${
                                  verification.invalid.length
                                    ? "border-destructive/30 bg-destructive/10"
                                    : "border-border bg-muted/30"
                                }`}
                              >
                                <div
                                  className={`text-lg font-bold ${
                                    verification.invalid.length
                                      ? "text-destructive"
                                      : "text-card-foreground"
                                  }`}
                                >
                                  {verification.invalid.length}
                                </div>
                                <div
                                  className={`text-xs ${
                                    verification.invalid.length
                                      ? "text-destructive/80"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  Will be skipped
                                </div>
                              </div>
                            </div>

                            {/* Problem rows */}
                            {verification.invalid.length > 0 && (
                              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3">
                                <div className="flex items-center justify-between gap-2 mb-2">
                                  <p className="text-xs font-medium text-destructive">
                                    Rows with problems (not{" "}
                                    {isEditMode ? "updated" : "imported"}):
                                  </p>
                                  <button
                                    type="button"
                                    onClick={handleDownloadProblems}
                                    className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-muted-foreground hover:text-card-foreground hover:bg-muted rounded-md transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Download problems
                                  </button>
                                </div>
                                <div className="max-h-48 overflow-y-auto space-y-1">
                                  {verification.invalid
                                    .slice(0, 200)
                                    .map((entry) => (
                                      <div
                                        key={entry.rowNumber}
                                        className="text-xs text-destructive/90 flex gap-2"
                                      >
                                        <span className="font-mono opacity-70 whitespace-nowrap">
                                          Row {entry.rowNumber}
                                        </span>
                                        <span className="break-words flex-1">
                                          {entry.errors
                                            .map(
                                              (e) => `${e.field}: ${e.error}`,
                                            )
                                            .join("; ")}
                                        </span>
                                      </div>
                                    ))}
                                  {verification.invalid.length > 200 && (
                                    <p className="text-xs text-muted-foreground">
                                      ...and {verification.invalid.length - 200}{" "}
                                      more - download the problems file to see
                                      all of them.
                                    </p>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground mt-2">
                                  {verification.valid.length > 0
                                    ? `Fix these rows and re-upload, or continue to ${isEditMode ? "update" : "import"} only the ${verification.valid.length} valid row(s).`
                                    : "Nothing to import - fix these rows and upload the file again."}
                                </p>
                              </div>
                            )}

                            {verification.valid.length > 0 && (
                              <div className="flex gap-2 flex-wrap">
                                {/* VIEW DATA BUTTON */}
                                {!isExpanded && (
                                  <button
                                    onClick={() => setIsExpanded(true)}
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium border border-border bg-card hover:bg-muted text-card-foreground rounded-md transition-colors"
                                  >
                                    <Eye className="w-4 h-4" />
                                    View Valid Rows
                                  </button>
                                )}

                                <button
                                  onClick={handleBulkCreate}
                                  className="flex-[2] flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-success/80 text-success-foreground rounded-md hover:bg-success/90 transition-colors"
                                >
                                  <Upload className="w-4 h-4" />
                                  {isEditMode ? "Update" : "Import"}{" "}
                                  {verification.valid.length} valid row
                                  {verification.valid.length === 1 ? "" : "s"}
                                </button>
                              </div>
                            )}

                            {verification.valid.length === 0 && (
                              <button
                                type="button"
                                onClick={handleRemoveFile}
                                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                              >
                                <Upload className="w-4 h-4" />
                                Upload fixed file
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Progress Bar */}
                  {isProcessing && (
                    <div className="space-y-2">
                      <div className="w-full bg-muted rounded-full h-2">
                        <div
                          className="bg-primary h-2 rounded-full transition-all duration-300 ease-out"
                          style={{
                            width: progress.percentage
                              ? `${progress.percentage}%`
                              : "20%",
                          }}
                        />
                      </div>
                      {progress.current && progress.total && (
                        <p className="text-xs text-muted-foreground text-center">
                          {progress.current} of {progress.total} items processed
                        </p>
                      )}
                    </div>
                  )}

                  {/* Results Summary */}
                  {importStatus === "success" && results && (
                    <div className="bg-success/10 border border-success/20 rounded-lg p-4">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-5 h-5 text-success" />
                          <h4 className="font-medium text-success">
                            {isEditMode ? "Update Complete" : "Import Complete"}
                          </h4>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleCopyResults}
                            title="Copy results summary"
                            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-muted-foreground hover:text-card-foreground hover:bg-muted rounded-md transition-colors"
                          >
                            {resultsCopied ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {resultsCopied ? "Copied" : "Copy"}
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadResults}
                            title="Download results as CSV"
                            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-muted-foreground hover:text-card-foreground hover:bg-muted rounded-md transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </button>
                        </div>
                      </div>
                      <div
                        className={`grid ${results.skipped?.length ? "grid-cols-4" : "grid-cols-3"} gap-4 text-sm mb-2`}
                      >
                        <div className="text-center">
                          <div className="font-bold text-success">
                            {results.successful.length}
                          </div>
                          <div className="text-success/80 text-xs">Success</div>
                        </div>
                        <div className="text-center">
                          <div className="font-bold text-destructive">
                            {results.failed.length}
                          </div>
                          <div className="text-destructive/80 text-xs">
                            Failed
                          </div>
                        </div>
                        {results.skipped?.length > 0 && (
                          <div className="text-center">
                            <div className="font-bold text-warning">
                              {results.skipped.length}
                            </div>
                            <div className="text-warning/80 text-xs">
                              Skipped
                            </div>
                          </div>
                        )}
                        <div className="text-center">
                          <div className="font-bold text-card-foreground">
                            {results.total}
                          </div>
                          <div className="text-muted-foreground text-xs">
                            Total
                          </div>
                        </div>
                      </div>
                      {results.failed.length > 0 && (
                        <div className="mt-3 p-2 bg-destructive/10 border border-destructive/20 rounded h-full overflow-y-auto">
                          <p className="text-xs text-destructive font-medium mb-1">
                            Failures:
                          </p>
                          <div className="space-y-1">
                            {results.failed.map((failed, index) => {
                              const identifier = getRowIdentifier(
                                failed.item,
                                effectiveFieldMapping,
                              );
                              return (
                                <div
                                  key={index}
                                  className="text-xs text-destructive/80 flex flex-col gap-0.5"
                                >
                                  <div className="flex gap-2">
                                    <span className="font-mono opacity-70">
                                      Row {failed.index + 1}:
                                    </span>
                                    <span className="break-words flex-1">
                                      {failed.error}
                                    </span>
                                  </div>
                                  {identifier && (
                                    <span className="ml-6 text-destructive/60 break-words">
                                      {identifier}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Error Display */}
                  {(importStatus === "error" || importStatus === "cancelled") &&
                    error && (
                      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-center">
                        <FileX className="w-8 h-8 text-destructive mx-auto mb-2" />
                        <p className="text-sm font-medium text-destructive mb-1">
                          {importStatus === "cancelled"
                            ? "Cancelled"
                            : "Failed"}
                        </p>
                        <p className="text-xs text-destructive/80 whitespace-pre-line">
                          {error}
                        </p>
                      </div>
                    )}

                  {/* Required Fields Info - Original Design Restored */}
                  {importConfig && importStatus === "idle" && !selectedFile && (
                    <div className="bg-muted/30 overflow-y-auto max-h-[20vh] rounded-lg p-4">
                      <h4 className="text-sm font-medium text-card-foreground mb-2">
                        Required Columns:
                      </h4>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {effectiveFieldMapping.map((field, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${field.required ? "bg-destructive" : "bg-muted-foreground"}`}
                            />
                            <span className="text-muted-foreground">
                              {field.csvHeader || field.header}
                              {field.required && (
                                <span className="text-destructive ml-1">*</span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground mt-2">
                        <span className="text-destructive">*</span> Required
                        fields
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Buttons */}
              <div className="bg-muted/20 px-4 py-3 sm:flex sm:flex-row-reverse sm:px-6 border-t border-border flex-shrink-0">
                {importStatus === "success" ? (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex w-full justify-center items-center gap-2 rounded-md px-4 py-2 text-sm font-medium bg-success text-success-foreground hover:bg-success/90 transition-colors sm:w-auto"
                  >
                    <CheckCircle className="w-4 h-4" />
                    Done
                  </button>
                ) : importStatus === "error" ? (
                  <div className="flex gap-2 w-full sm:w-auto sm:flex-row-reverse">
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      className="flex-1 sm:flex-none inline-flex justify-center items-center gap-2 rounded-md px-4 py-2 text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                      Try Again
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="flex-1 sm:flex-none inline-flex justify-center rounded-md bg-background px-4 py-2 text-sm font-medium text-muted-foreground shadow-sm ring-1 ring-inset ring-border hover:bg-muted hover:text-card-foreground transition-colors"
                    >
                      Close
                    </button>
                  </div>
                ) : isProcessing ? (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex w-full justify-center items-center gap-2 rounded-md px-4 py-2 text-sm font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors sm:w-auto"
                  >
                    <X className="w-4 h-4" />
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-3 inline-flex w-full justify-center rounded-md bg-background px-4 py-2 text-sm font-medium text-muted-foreground shadow-sm ring-1 ring-inset ring-border hover:bg-muted hover:text-card-foreground transition-colors sm:mt-0 sm:w-auto"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BulkImportModal;
