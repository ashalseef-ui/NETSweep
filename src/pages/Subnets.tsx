import React, { useRef, useState } from 'react';
import { useNetwork } from '../context/NetworkContext';
import { SubnetRecord } from '../types/subnet';
import {
  downloadDemoSubnetCsv,
  ParsedSubnetCsvRow,
  parseSubnetsCsv,
} from '../utils/subnetCsv';
import {
  Network,
  Plus,
  Radar,
  RotateCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Layers,
  X,
  Power,
  Upload,
  Download,
  FileSpreadsheet
} from 'lucide-react';

export const Subnets: React.FC = () => {
  const {
    subnets,
    devices,
    networkInfo,
    isScanning,
    startScan,
    createSubnet,
    updateSubnet,
    deleteSubnet,
    selectDevice,
    navigateTo
  } = useNetwork();

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [cidr, setCidr] = useState('');
  const [vlanId, setVlanId] = useState('');
  const [gateway, setGateway] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedGridSubnetId, setSelectedGridSubnetId] = useState<string | null>(null);

  // CSV Bulk Import state
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvRows, setCsvRows] = useState<ParsedSubnetCsvRow[]>([]);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvResultMsg, setCsvResultMsg] = useState<string | null>(null);
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const activeGridSubnet: SubnetRecord | undefined =
    subnets.find(s => s.id === selectedGridSubnetId) || subnets[0];

  const handleAddSubnet = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!cidr.trim()) {
      setFormError('CIDR block is required (e.g. 10.20.30.0/24).');
      return;
    }
    setIsSubmitting(true);
    try {
      const created = await createSubnet({
        name: name.trim() || cidr.trim(),
        cidr: cidr.trim(),
        vlanId: vlanId.trim() || undefined,
        gateway: gateway.trim() || undefined,
        description: description.trim() || undefined,
        scanEnabled: true,
      });
      setSelectedGridSubnetId(created.id);
      setName('');
      setCidr('');
      setVlanId('');
      setGateway('');
      setDescription('');
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add subnet.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadCsvFile = async (file: File) => {
    setCsvError(null);
    setCsvResultMsg(null);
    try {
      const text = await file.text();
      const parsed = parseSubnetsCsv(text, subnets);
      if (parsed.length === 0) {
        setCsvError('No subnet rows found in CSV. Ensure a CIDR column (e.g. 10.20.10.0/24) is present.');
        setCsvRows([]);
        setCsvFileName(file.name);
        return;
      }
      setCsvFileName(file.name);
      setCsvRows(parsed);
      setShowCsvImport(true);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Unable to read CSV file.');
    }
  };

  const handleCsvInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await loadCsvFile(file);
    }
  };

  const handleCsvDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingCsv(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await loadCsvFile(file);
    }
  };

  const handleImportCsvRows = async () => {
    const readyRows = csvRows.filter(r => !r.error && !r.duplicateReason);
    if (readyRows.length === 0) return;

    setIsImportingCsv(true);
    setCsvError(null);
    setCsvResultMsg(null);

    let imported = 0;
    let lastCreatedId: string | null = null;
    const updatedRows = [...csvRows];

    for (const row of readyRows) {
      try {
        const created = await createSubnet(row.input);
        imported++;
        lastCreatedId = created.id;
        const idx = updatedRows.findIndex(r => r.rowNumber === row.rowNumber);
        if (idx >= 0) {
          updatedRows[idx] = {
            ...updatedRows[idx],
            duplicateReason: 'Imported',
          };
        }
      } catch (err) {
        const idx = updatedRows.findIndex(r => r.rowNumber === row.rowNumber);
        if (idx >= 0) {
          updatedRows[idx] = {
            ...updatedRows[idx],
            error: err instanceof Error ? err.message : 'Import failed',
          };
        }
      }
    }

    setCsvRows(updatedRows);
    if (lastCreatedId) setSelectedGridSubnetId(lastCreatedId);

    const skippedCount = csvRows.length - imported;
    if (imported > 0) {
      setCsvResultMsg(
        `Imported ${imported} subnet${imported === 1 ? '' : 's'}${
          skippedCount > 0 ? ` (${skippedCount} skipped)` : ''
        }.`
      );
    } else {
      setCsvError('No subnets were imported. Review row errors below.');
    }
    setIsImportingCsv(false);
  };

  const resetCsvPanel = () => {
    setCsvFileName(null);
    setCsvRows([]);
    setCsvError(null);
    setCsvResultMsg(null);
    setShowCsvImport(false);
  };

  const handleScanTarget = (target: string, type: 'quick' | 'full' = 'quick') => {
    navigateTo('scanner');
    startScan(type, target);
  };

  const enabledCount = subnets.filter(s => s.scanEnabled).length;
  const totalManagedHosts = subnets.reduce((acc, s) => acc + s.totalHosts, 0);

  // Derive /24 grid prefix for the selected subnet
  const gridPrefix = (() => {
    if (!activeGridSubnet) return '';
    const ipPart = activeGridSubnet.cidr.split('/')[0];
    if (!ipPart || !ipPart.includes('.')) return '';
    return ipPart.split('.').slice(0, 3).join('.') + '.';
  })();

  return (
    <div className="space-y-3.5 max-w-[1440px] mx-auto" style={{ padding: 'var(--nw-shell-pad)' }}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold font-[family-name:var(--font-display)] text-neutral-900 dark:text-neutral-100">
              Subnets &amp; VLAN IPAM
            </h2>
            <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              · {subnets.length} subnets
            </span>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Manage auto-detected interface networks and additional routed VLANs ({totalManagedHosts.toLocaleString()} managed host slots).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowAddForm(v => !v);
              setShowCsvImport(false);
            }}
            className="px-3.5 py-2 nw-surface hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold rounded-[var(--nw-radius)] border border-neutral-300 dark:border-neutral-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5 nw-accent-text" />}
            <span>{showAddForm ? 'Cancel' : 'Add Subnet / VLAN'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowCsvImport(v => !v);
              setShowAddForm(false);
            }}
            className="px-3.5 py-2 nw-surface hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs font-semibold rounded-[var(--nw-radius)] border border-neutral-300 dark:border-neutral-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {showCsvImport ? <X className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5 nw-accent-text" />}
            <span>{showCsvImport ? 'Close CSV' : 'Import CSV'}</span>
          </button>

          <button
            type="button"
            onClick={downloadDemoSubnetCsv}
            className="px-3 py-2 nw-surface hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-xs font-medium rounded-[var(--nw-radius)] border border-neutral-300 dark:border-neutral-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title="Download sample subnets CSV template"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Demo CSV</span>
          </button>

          <button
            onClick={() => handleScanTarget('all', 'quick')}
            disabled={isScanning || enabledCount === 0}
            className="px-4 py-2 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-semibold rounded-[var(--nw-radius)] hover:bg-neutral-800 dark:hover:bg-white transition-colors flex items-center gap-2 shadow-xs disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isScanning ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Scanning...</span>
              </>
            ) : (
              <>
                <Radar className="w-3.5 h-3.5 nw-accent-text" />
                <span>Scan All Enabled ({enabledCount})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Hidden File Input for CSV Upload */}
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleCsvInputChange}
        className="hidden"
      />

      {/* Bulk CSV Import Panel */}
      {showCsvImport && (
        <div className="nw-surface border p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-200/70 dark:border-neutral-800 pb-2.5">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 nw-accent-text shrink-0" />
              <div>
                <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                  Import Subnets &amp; VLANs from CSV
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Columns: <span className="font-mono">name, cidr, vlanId, gateway, description, scanEnabled</span> (IPv4 /20 – /32)
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={downloadDemoSubnetCsv}
                className="px-2.5 py-1.5 text-xs font-medium rounded-[var(--nw-radius)] border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Demo CSV</span>
              </button>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold rounded-[var(--nw-radius)] nw-accent-bg text-white hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{csvFileName ? 'Choose Another CSV' : 'Upload CSV File'}</span>
              </button>
              <button
                type="button"
                onClick={resetCsvPanel}
                className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                title="Close CSV import"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {csvError && (
            <div className="p-2 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{csvError}</span>
            </div>
          )}

          {csvResultMsg && (
            <div className="p-2 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{csvResultMsg}</span>
            </div>
          )}

          {csvRows.length === 0 ? (
            <div
              onDragOver={e => {
                e.preventDefault();
                setIsDraggingCsv(true);
              }}
              onDragLeave={() => setIsDraggingCsv(false)}
              onDrop={handleCsvDrop}
              onClick={() => csvInputRef.current?.click()}
              className={`border border-dashed rounded-[var(--nw-radius)] p-5 text-center cursor-pointer transition-colors ${
                isDraggingCsv
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : 'border-neutral-300 dark:border-neutral-700 hover:border-neutral-400 dark:hover:border-neutral-600 bg-neutral-50/60 dark:bg-neutral-900/40'
              }`}
            >
              <Upload className="w-5 h-5 mx-auto text-neutral-400 mb-1.5" />
              <div className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                Drop a <span className="font-mono">.csv</span> file here or click to browse
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Need a template? Click <strong>Download Demo CSV</strong> above to get a ready-to-edit 5-VLAN example.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {(() => {
                const readyCount = csvRows.filter(r => !r.error && !r.duplicateReason).length;
                const skippedCount = csvRows.length - readyCount;

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-3 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                          {csvFileName}
                        </span>
                        <span>· {csvRows.length} rows</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          · {readyCount} ready
                        </span>
                        {skippedCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400">
                            · {skippedCount} skipped
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCsvFileName(null);
                            setCsvRows([]);
                            setCsvError(null);
                            setCsvResultMsg(null);
                          }}
                          className="px-2.5 py-1 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 whitespace-nowrap shrink-0"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          disabled={isImportingCsv || readyCount === 0}
                          onClick={handleImportCsvRows}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-[var(--nw-radius)] transition-colors whitespace-nowrap shrink-0"
                        >
                          {isImportingCsv
                            ? 'Importing...'
                            : `Import ${readyCount} Valid Subnet${readyCount === 1 ? '' : 's'}`}
                        </button>
                      </div>
                    </div>

                    <div className="border border-neutral-200 dark:border-neutral-800 rounded-[var(--nw-radius)] overflow-x-auto max-h-56 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-neutral-50 dark:bg-neutral-900/60 border-b border-neutral-200 dark:border-neutral-800 text-[11px] text-neutral-500 dark:text-neutral-400">
                          <tr>
                            <th className="px-3 py-1.5 font-medium">Row</th>
                            <th className="px-3 py-1.5 font-medium">Name</th>
                            <th className="px-3 py-1.5 font-medium">IPv4 CIDR</th>
                            <th className="px-3 py-1.5 font-medium">VLAN</th>
                            <th className="px-3 py-1.5 font-medium">Gateway</th>
                            <th className="px-3 py-1.5 font-medium">Auto-Scan</th>
                            <th className="px-3 py-1.5 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
                          {csvRows.map(row => (
                            <tr key={row.rowNumber} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30">
                              <td className="px-3 py-1.5 font-mono text-[11px] text-neutral-400">
                                #{row.rowNumber}
                              </td>
                              <td className="px-3 py-1.5 font-medium text-neutral-900 dark:text-neutral-100 max-w-[180px] truncate">
                                {row.input.name}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-neutral-700 dark:text-neutral-300">
                                {row.input.cidr || '—'}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-neutral-500 dark:text-neutral-400">
                                {row.input.vlanId || '—'}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-neutral-500 dark:text-neutral-400">
                                {row.input.gateway || '—'}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-[11px] text-neutral-500">
                                {row.input.scanEnabled ? 'Enabled' : 'Manual'}
                              </td>
                              <td className="px-3 py-1.5 text-[11px]">
                                {row.error ? (
                                  <span className="text-red-600 dark:text-red-400 font-medium">
                                    {row.error}
                                  </span>
                                ) : row.duplicateReason ? (
                                  <span
                                    className={`font-medium ${
                                      row.duplicateReason === 'Imported'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {row.duplicateReason}
                                  </span>
                                ) : (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                    Ready
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Add Custom Subnet Form (Compact Horizontal Row Layout) */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubnet}
          className="nw-surface border p-4 space-y-3 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-neutral-200/70 dark:border-neutral-800 pb-2">
            <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              Register Routed Subnet or VLAN
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setShowCsvImport(true);
                }}
                className="text-[11px] font-semibold nw-accent-text hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3 h-3" />
                <span>Bulk Import CSV</span>
              </button>
              <span className="text-[11px] text-neutral-400 font-mono">IPv4 /20 – /32</span>
            </div>
          </div>

          {formError && (
            <div className="p-2 rounded bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Single-row primary entries: Name, IPv4 CIDR, VLAN ID, Gateway IP */}
          <div className="grid grid-cols-1 sm:grid-cols-[1.35fr_1.15fr_0.6fr_1fr] gap-2.5 text-xs">
            <div>
              <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block mb-1">
                Subnet Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Corp Servers VLAN"
                className="w-full px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block mb-1">
                IPv4 CIDR *
              </label>
              <input
                type="text"
                required
                value={cidr}
                onChange={e => setCidr(e.target.value)}
                placeholder="10.20.30.0/24"
                className="w-full px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block mb-1">
                VLAN ID (Optional)
              </label>
              <input
                type="text"
                value={vlanId}
                onChange={e => setVlanId(e.target.value)}
                placeholder="20"
                className="w-full px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block mb-1">
                Gateway IP (Optional)
              </label>
              <input
                type="text"
                value={gateway}
                onChange={e => setGateway(e.target.value)}
                placeholder="10.20.30.1"
                className="w-full px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-mono"
              />
            </div>
          </div>

          {/* Compact horizontal row for Notes + Save/Cancel */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 text-xs">
            <div className="flex-1">
              <label className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block mb-1">
                Description / Notes
              </label>
              <input
                type="text"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Routing zone, DHCP scope, or site notes"
                className="w-full px-2.5 py-1.5 rounded-[var(--nw-radius)] bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-[var(--nw-radius)] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmitting ? 'Adding...' : 'Save Subnet'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Subnets Horizontal Lines List */}
      <div className="nw-surface border overflow-hidden shadow-xs">
        {subnets.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-400">
            No active subnets detected yet. Add a custom subnet or connect to a network interface.
          </div>
        ) : (
          <>
            {/* Column Headers (Desktop) */}
            <div className="hidden lg:grid lg:grid-cols-[minmax(240px,2.2fr)_minmax(110px,0.9fr)_minmax(145px,1fr)_minmax(140px,1fr)_auto] gap-4 px-4 py-2.5 border-b border-neutral-200/80 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              <span>Subnet &amp; VLAN</span>
              <span>Gateway</span>
              <span>Online / Tracked / Cap</span>
              <span>Utilization</span>
              <span className="text-right">Actions</span>
            </div>

            <div className="divide-y divide-neutral-200/70 dark:divide-neutral-800">
              {subnets.map(sub => {
                const isSelected = activeGridSubnet?.id === sub.id;
                const utilPct = sub.utilizationPercent ?? 0;

                return (
                  <div
                    key={sub.id}
                    onClick={() => setSelectedGridSubnetId(sub.id)}
                    className={`px-4 py-2.5 cursor-pointer transition-colors flex flex-col lg:grid lg:grid-cols-[minmax(240px,2.2fr)_minmax(110px,0.9fr)_minmax(145px,1fr)_minmax(140px,1fr)_auto] lg:items-center gap-2.5 lg:gap-4 ${
                      isSelected
                        ? 'bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08]'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                    }`}
                  >
                    {/* Col 1: Name, CIDR, VLAN & description */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Network
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'nw-accent-text' : 'text-neutral-400'
                          }`}
                        />
                        <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100 truncate">
                          {sub.name}
                        </span>
                        <span className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
                          {sub.cidr}
                        </span>
                        {sub.vlanId && (
                          <span className="font-mono text-[11px] text-sky-600 dark:text-sky-400">
                            · VLAN {sub.vlanId}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-neutral-400 uppercase">
                          · {sub.source}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate pl-5.5 mt-0.5">
                        {sub.description ||
                          (sub.interfaceName ? `Interface ${sub.interfaceName}` : 'Configured routed subnet')}
                      </p>
                    </div>

                    {/* Col 2: Gateway */}
                    <div className="flex items-center justify-between lg:block text-xs">
                      <span className="text-[11px] text-neutral-400 lg:hidden">Gateway</span>
                      <span className="font-mono text-neutral-700 dark:text-neutral-300 tabular-nums truncate">
                        {sub.gateway || '—'}
                      </span>
                    </div>

                    {/* Col 3: Online / Tracked / Capacity */}
                    <div className="flex items-center justify-between lg:block text-xs">
                      <span className="text-[11px] text-neutral-400 lg:hidden">Hosts</span>
                      <div className="font-mono tabular-nums flex items-center gap-1">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {sub.onlineCount ?? 0}
                        </span>
                        <span className="text-neutral-400">/</span>
                        <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {sub.deviceCount ?? 0}
                        </span>
                        <span className="text-neutral-400">/</span>
                        <span className="text-neutral-500 dark:text-neutral-400">
                          {sub.totalHosts}
                        </span>
                      </div>
                    </div>

                    {/* Col 4: IPAM Utilization Bar + % */}
                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 bg-neutral-200/80 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div
                          className="h-full nw-accent-bg transition-all"
                          style={{ width: `${Math.max(sub.deviceCount ? 2 : 0, utilPct)}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums w-9 text-right shrink-0">
                        {utilPct}%
                      </span>
                    </div>

                    {/* Col 5: Actions */}
                    <div
                      className="flex items-center justify-end gap-1.5 shrink-0"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        onClick={() => handleScanTarget(sub.id, 'quick')}
                        disabled={isScanning}
                        className="px-2.5 py-1 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-[11px] font-semibold rounded-[var(--nw-radius)] hover:opacity-90 transition-opacity flex items-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Radar className="w-3 h-3 text-emerald-500" />
                        <span>Quick</span>
                      </button>
                      <button
                        onClick={() => handleScanTarget(sub.id, 'full')}
                        disabled={isScanning}
                        className="px-2.5 py-1 bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 text-[11px] font-medium rounded-[var(--nw-radius)] hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Full
                      </button>

                      {sub.source === 'custom' && (
                        <>
                          <button
                            onClick={() => updateSubnet(sub.id, { scanEnabled: !sub.scanEnabled })}
                            className={`p-1.5 rounded-[var(--nw-radius)] border text-xs transition-colors shrink-0 ${
                              sub.scanEnabled
                                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                                : 'border-neutral-200 dark:border-neutral-700 text-neutral-400'
                            }`}
                            title={sub.scanEnabled ? 'Included in Scan All' : 'Excluded from Scan All'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteSubnet(sub.id)}
                            className="p-1.5 rounded-[var(--nw-radius)] border border-neutral-200 dark:border-neutral-700 text-neutral-400 hover:text-red-500 hover:border-red-300 transition-colors shrink-0"
                            title="Remove custom subnet"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Selected Subnet IPv4 Allocation Heat Map */}
      {activeGridSubnet && gridPrefix && (
        <div className="nw-surface border p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-2">
            <div>
              <h3 className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>IPAM Allocation Map — {activeGridSubnet.name} ({activeGridSubnet.cidr})</span>
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Visual /24 slice ({gridPrefix}1 — {gridPrefix}254). Click any populated cell to inspect that asset.
              </p>
            </div>
            {activeGridSubnet.lastScannedAt && (
              <span className="text-[11px] font-mono text-neutral-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Scanned {new Date(activeGridSubnet.lastScannedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          <div className="grid grid-cols-16 sm:grid-cols-32 gap-1 p-3 bg-neutral-50 dark:bg-neutral-950/50 rounded border border-neutral-200 dark:border-neutral-800">
            {Array.from({ length: 254 }, (_, i) => {
              const octet = i + 1;
              const ipStr = `${gridPrefix}${octet}`;
              const matchedDevice = devices.find(d => d.ip === ipStr);
              const isLocalHost = networkInfo?.localIp === ipStr;
              const isGateway = activeGridSubnet.gateway === ipStr || networkInfo?.gateway === ipStr;

              return (
                <div
                  key={octet}
                  onClick={() => matchedDevice && selectDevice(matchedDevice.id)}
                  title={`${ipStr}${
                    matchedDevice
                      ? ` — ${matchedDevice.customAlias || matchedDevice.name} (${matchedDevice.status})`
                      : isLocalHost
                      ? ' (This Host)'
                      : isGateway
                      ? ' (Gateway)'
                      : ' (Available)'
                  }`}
                  className={`h-4 rounded-xs transition-colors ${
                    matchedDevice ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isGateway
                      ? 'bg-amber-500'
                      : isLocalHost
                      ? 'bg-sky-500'
                      : matchedDevice?.status === 'online'
                      ? 'bg-emerald-500'
                      : matchedDevice?.status === 'offline'
                      ? 'bg-neutral-400 dark:bg-neutral-600'
                      : 'bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
