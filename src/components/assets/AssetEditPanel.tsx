import React, { useState, useEffect } from 'react';
import { Device, DeviceAssetInfo } from '../../types/device';
import { Briefcase, Check, Edit2, X } from 'lucide-react';

interface AssetEditPanelProps {
  device: Device;
  onSave: (asset: DeviceAssetInfo, vlanId?: string) => Promise<void>;
  defaultEditing?: boolean;
  onCancel?: () => void;
}

export const AssetEditPanel: React.FC<AssetEditPanelProps> = ({
  device,
  onSave,
  defaultEditing = false,
  onCancel
}) => {
  const [isEditing, setIsEditing] = useState(defaultEditing);
  const [isSaving, setIsSaving] = useState(false);

  const a = device.asset || {};
  const [assetTag, setAssetTag] = useState(a.assetTag || '');
  const [owner, setOwner] = useState(a.owner || '');
  const [department, setDepartment] = useState(a.department || '');
  const [location, setLocation] = useState(a.location || '');
  const [rack, setRack] = useState(a.rack || '');
  const [switchPort, setSwitchPort] = useState(a.switchPort || '');
  const [serialNumber, setSerialNumber] = useState(a.serialNumber || '');
  const [model, setModel] = useState(a.model || '');
  const [criticality, setCriticality] = useState<NonNullable<DeviceAssetInfo['criticality']>>(
    a.criticality || 'standard'
  );
  const [ipAssignment, setIpAssignment] = useState<NonNullable<DeviceAssetInfo['ipAssignment']>>(
    a.ipAssignment || 'dhcp'
  );
  const [auditStatus, setAuditStatus] = useState<NonNullable<DeviceAssetInfo['auditStatus']>>(
    a.auditStatus || 'pending'
  );
  const [vlanId, setVlanId] = useState(device.vlanId || a.vlanId || '');
  const [purchaseDate, setPurchaseDate] = useState(a.purchaseDate || '');
  const [warrantyExpiry, setWarrantyExpiry] = useState(a.warrantyExpiry || '');

  useEffect(() => {
    const next = device.asset || {};
    setAssetTag(next.assetTag || '');
    setOwner(next.owner || '');
    setDepartment(next.department || '');
    setLocation(next.location || '');
    setRack(next.rack || '');
    setSwitchPort(next.switchPort || '');
    setSerialNumber(next.serialNumber || '');
    setModel(next.model || '');
    setCriticality(next.criticality || 'standard');
    setIpAssignment(next.ipAssignment || 'dhcp');
    setAuditStatus(next.auditStatus || 'pending');
    setVlanId(device.vlanId || next.vlanId || '');
    setPurchaseDate(next.purchaseDate || '');
    setWarrantyExpiry(next.warrantyExpiry || '');
  }, [device]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave(
        {
          assetTag,
          owner,
          department,
          location,
          rack,
          switchPort,
          serialNumber,
          model,
          criticality,
          ipAssignment,
          auditStatus,
          vlanId,
          purchaseDate,
          warrantyExpiry,
        },
        vlanId.trim() || undefined
      );
      if (!defaultEditing) {
        setIsEditing(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-md p-4 space-y-3 transition-colors">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-900 dark:text-neutral-100">
          <Briefcase className="w-3.5 h-3.5 text-emerald-500" />
          <span>Asset Management Record</span>
        </div>

        {!isEditing ? (
          <button
            onClick={() => setIsEditing(true)}
            className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium hover:underline inline-flex items-center gap-1"
          >
            <Edit2 className="w-3 h-3" />
            <span>Edit Asset Fields</span>
          </button>
        ) : (
          <button
            onClick={() => {
              if (onCancel) onCancel();
              else setIsEditing(false);
            }}
            className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {!isEditing ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Asset Tag</div>
            <div className="font-mono font-semibold text-neutral-900 dark:text-neutral-100">
              {a.assetTag || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Owner / Dept</div>
            <div className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
              {[a.owner, a.department].filter(Boolean).join(' · ') || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Location / Rack</div>
            <div className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
              {[a.location, a.rack].filter(Boolean).join(' / ') || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Switch Port</div>
            <div className="font-mono text-neutral-800 dark:text-neutral-200">
              {a.switchPort || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Model / Serial</div>
            <div className="font-mono text-neutral-800 dark:text-neutral-200 truncate">
              {[a.model, a.serialNumber].filter(Boolean).join(' · ') || '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Subnet / VLAN</div>
            <div className="font-mono text-neutral-800 dark:text-neutral-200">
              {device.subnetCidr || '—'}{device.vlanId || a.vlanId ? ` (VLAN ${device.vlanId || a.vlanId})` : ''}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Criticality / IP</div>
            <div className="capitalize font-medium text-neutral-800 dark:text-neutral-200">
              {a.criticality || 'standard'} · {(a.ipAssignment || 'dhcp').toUpperCase()}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-neutral-400">Warranty / Audit</div>
            <div className="font-mono text-neutral-800 dark:text-neutral-200">
              {a.warrantyExpiry || '—'} · <span className="capitalize font-sans">{a.auditStatus || 'pending'}</span>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Asset Tag</label>
              <input
                type="text"
                value={assetTag}
                onChange={e => setAssetTag(e.target.value)}
                placeholder="e.g. AST-0142"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Owner</label>
              <input
                type="text"
                value={owner}
                onChange={e => setOwner(e.target.value)}
                placeholder="e.g. Infra Ops"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Department</label>
              <input
                type="text"
                value={department}
                onChange={e => setDepartment(e.target.value)}
                placeholder="e.g. Engineering"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Location / Room</label>
              <input
                type="text"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder="e.g. HQ MDF"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Rack / Slot</label>
              <input
                type="text"
                value={rack}
                onChange={e => setRack(e.target.value)}
                placeholder="e.g. Rack-A U12"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Switch Port</label>
              <input
                type="text"
                value={switchPort}
                onChange={e => setSwitchPort(e.target.value)}
                placeholder="e.g. sw-core:Gi1/0/14"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Hardware Model</label>
              <input
                type="text"
                value={model}
                onChange={e => setModel(e.target.value)}
                placeholder="e.g. Catalyst 9300"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Serial Number</label>
              <input
                type="text"
                value={serialNumber}
                onChange={e => setSerialNumber(e.target.value)}
                placeholder="e.g. SN9482019A"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Criticality</label>
              <select
                value={criticality}
                onChange={e => setCriticality(e.target.value as NonNullable<DeviceAssetInfo['criticality']>)}
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="standard">Standard</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">IP Assignment</label>
              <select
                value={ipAssignment}
                onChange={e => setIpAssignment(e.target.value as NonNullable<DeviceAssetInfo['ipAssignment']>)}
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              >
                <option value="dhcp">DHCP</option>
                <option value="static">Static IP</option>
                <option value="reserved">DHCP Reserved</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Audit Status</label>
              <select
                value={auditStatus}
                onChange={e => setAuditStatus(e.target.value as NonNullable<DeviceAssetInfo['auditStatus']>)}
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100"
              >
                <option value="verified">Verified</option>
                <option value="pending">Pending Audit</option>
                <option value="flagged">Flagged</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">VLAN ID</label>
              <input
                type="text"
                value={vlanId}
                onChange={e => setVlanId(e.target.value)}
                placeholder="e.g. 20"
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>

            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Purchase Date</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={e => setPurchaseDate(e.target.value)}
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>
            <div>
              <label className="text-[11px] text-neutral-500 block mb-1">Warranty Expiry</label>
              <input
                type="date"
                value={warrantyExpiry}
                onChange={e => setWarrantyExpiry(e.target.value)}
                className="w-full p-1.5 rounded bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 font-mono text-neutral-900 dark:text-neutral-100"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isSaving}
              className="px-3.5 py-1.5 bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 font-semibold rounded flex items-center gap-1 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save Asset Record'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onCancel) onCancel();
                else setIsEditing(false);
              }}
              className="px-3 py-1.5 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 rounded"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
