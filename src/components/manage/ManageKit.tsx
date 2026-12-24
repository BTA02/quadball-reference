import React from 'react';
import { CheckCircle2, Edit2, Plus, Search, Trash2, X, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

/*
 * The one pattern every Manage section uses for add / edit / delete:
 *
 *   SectionCard  header with the section name and count, a search box, and "+ Add <thing>"
 *                on the right. The add form opens as an AddPanel at the top of the list.
 *   RowShell     one row per record: a one-line summary, then Edit and Delete on the right,
 *                always visible. Edit opens the fields under the summary with Save and Cancel.
 *                Save stays disabled until something changed; changed fields turn amber.
 *                Delete always asks first, and is only rendered for roles that may delete.
 */

export const fieldClass = (changed = false, extra = '') => cn(
  'w-full bg-white border rounded-lg px-3 py-2 text-sm outline-none focus:border-red-500 transition-colors',
  changed ? 'border-amber-400 bg-amber-50/40' : 'border-gray-200',
  extra,
);

export function Field({ label, hint, className, children }: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn('flex flex-col gap-1 min-w-0', className)}>
      <span className="text-[10px] uppercase font-bold text-gray-400 tracking-wider">
        {label}{hint && <span className="ml-1 normal-case font-normal text-gray-300">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function SectionCard({
  title, count, shown, search, onSearch, searchPlaceholder, addLabel, onAdd, adding, headerActions,
  dataTour, addTour, children,
}: {
  title: string;
  count: number;
  /** How many survive the search, when it's narrowing the list. */
  shown?: number;
  search?: string;
  onSearch?: (q: string) => void;
  searchPlaceholder?: string;
  /** Omit to hide the Add button (the role can't add, or the section has no add). */
  addLabel?: string;
  onAdd?: () => void;
  adding?: boolean;
  headerActions?: React.ReactNode;
  dataTour?: string;
  addTour?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-tour={dataTour} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex flex-col">
      <div className="p-4 border-b border-gray-200 bg-gray-50/60 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-baseline gap-2">
            <h3 className="text-lg font-bold text-gray-900">{title}</h3>
            <span className="text-xs text-gray-400 font-medium">
              {shown !== undefined && shown !== count ? `${shown} of ${count}` : count}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {headerActions}
            {addLabel && onAdd && (
              <button
                data-tour={addTour}
                onClick={onAdd}
                disabled={adding}
                className="flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-sm font-bold rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" /> {addLabel}
              </button>
            )}
          </div>
        </div>
        {onSearch && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={search || ''}
              onChange={e => onSearch(e.target.value)}
              placeholder={searchPlaceholder || `Search ${title.toLowerCase()}...`}
              className="w-full bg-white border border-gray-200 rounded-lg pl-9 pr-9 py-2 text-sm outline-none focus:border-red-500"
            />
            {search && (
              <button onClick={() => onSearch('')} title="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-600">
                <XCircle className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="divide-y divide-gray-100 max-h-[70vh] overflow-y-auto custom-scrollbar">
        {children}
      </div>
    </div>
  );
}

export function AddPanel({ title, submitLabel = 'Add', canSubmit = true, saving, onSubmit, onCancel, note, children }: {
  title: string;
  submitLabel?: string;
  canSubmit?: boolean;
  saving?: boolean;
  onSubmit: () => void | Promise<unknown>;
  onCancel: () => void;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <form
      onSubmit={e => { e.preventDefault(); if (canSubmit && !saving) onSubmit(); }}
      className="p-4 bg-red-50/40 border-l-4 border-red-500 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between">
        <h4 className="font-bold text-gray-900">{title}</h4>
        <button type="button" onClick={onCancel} title="Cancel" className="p-1 text-gray-400 hover:text-gray-700 rounded">
          <X className="w-4 h-4" />
        </button>
      </div>
      {note && <p className="text-xs text-gray-500 -mt-1">{note}</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">{children}</div>
      <FormButtons saveLabel={saving ? 'Adding...' : submitLabel} canSave={canSubmit && !saving} onCancel={onCancel} submit />
    </form>
  );
}

function FormButtons({ saveLabel, canSave, onSave, onCancel, submit }: {
  saveLabel: string;
  canSave: boolean;
  onSave?: () => void;
  onCancel: () => void;
  submit?: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={onCancel} className="px-3 py-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 rounded-lg">
        Cancel
      </button>
      <button
        type={submit ? 'submit' : 'button'}
        onClick={submit ? undefined : onSave}
        disabled={!canSave}
        className="flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-sm font-bold rounded-lg transition-colors"
      >
        <CheckCircle2 className="w-4 h-4" /> {saveLabel}
      </button>
    </div>
  );
}

export function RowShell({
  title, subtitle, badges, id, editing, onEdit, onCancel, onSave, canSave, saving,
  canEdit = true, canDelete = false, onDelete, extraActions, onClick, selected, children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  id?: string;
  editing?: boolean;
  onEdit?: () => void;
  onCancel?: () => void;
  onSave?: () => void;
  canSave?: boolean;
  saving?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  /** Should ask for confirmation itself; the row doesn't. */
  onDelete?: () => void;
  extraActions?: React.ReactNode;
  onClick?: () => void;
  selected?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn('transition-colors', editing ? 'bg-gray-50' : selected ? 'bg-red-50/50 border-l-4 border-red-500' : 'hover:bg-gray-50/70')}>
      <div className={cn('px-4 py-3 flex items-center justify-between gap-3', onClick && 'cursor-pointer')} onClick={onClick}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-sm text-gray-900 truncate">{title}</span>
            {badges}
          </div>
          {(subtitle || id) && (
            <p className="text-xs text-gray-500 truncate">
              {subtitle}
              {id && <span className="font-mono text-[10px] text-gray-300 ml-2">{id}</span>}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
          {extraActions}
          {canEdit && children && !editing && (
            <button
              onClick={onEdit}
              title="Edit"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase text-gray-500 border border-gray-200 bg-white rounded-md hover:text-gray-900 hover:border-gray-400 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" /> Edit
            </button>
          )}
          {canDelete && onDelete && (
            <button
              onClick={onDelete}
              title="Delete"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase text-gray-400 border border-gray-200 bg-white rounded-md hover:text-red-600 hover:border-red-400 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          )}
        </div>
      </div>
      {editing && children && (
        <div className="px-4 pb-4 flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">{children}</div>
          <FormButtons
            saveLabel={saving ? 'Saving...' : 'Save'}
            canSave={!!canSave && !saving}
            onSave={onSave}
            onCancel={() => onCancel?.()}
          />
        </div>
      )}
    </div>
  );
}

export function EmptyRow({ children }: { children: React.ReactNode }) {
  return <div className="p-8 text-center text-sm text-gray-400">{children}</div>;
}
