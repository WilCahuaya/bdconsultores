"use client";

import { useState, type ChangeEvent, type ReactNode } from "react";
import { FechaDdMmYyyyInput, useToast } from "@inventario/ui";
import { panelCardClass } from "@inventario/ui/panel";
import { AyudaIcono } from "@/components/AyudaIcono";
import { formatFechaInputDDMMYYYY, formatFechaISOToDDMMYYYY } from "@inventario/types";

const fieldClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function toDdMmYyyy(value: string | number | null | undefined): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return formatFechaISOToDDMMYYYY(iso[0]);
  return formatFechaInputDDMMYYYY(raw);
}

export function CopiarValor({ value }: { value: string }) {
  const { pushToast } = useToast();
  const texto = value.trim();
  if (!texto) return null;
  return (
    <button
      type="button"
      className="text-xs font-medium text-primary hover:underline"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void navigator.clipboard.writeText(texto).then(
          () => pushToast("Copiado."),
          () => pushToast("No se pudo copiar.", "error"),
        );
      }}
    >
      Copiar
    </button>
  );
}

export function Field({
  label,
  name,
  type = "text",
  defaultValue,
  required,
  readOnly,
  inputMode,
  maxLength,
  pattern,
  placeholder,
  autoComplete,
  title,
  value,
  onChange,
  copyable,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string | number | null;
  required?: boolean;
  readOnly?: boolean;
  inputMode?: "text" | "numeric" | "tel" | "email";
  maxLength?: number;
  pattern?: string;
  placeholder?: string;
  autoComplete?: string;
  title?: string;
  value?: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  copyable?: boolean;
}) {
  const copyValue = String(value ?? defaultValue ?? "").trim();
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {copyable ? <CopiarValor value={copyValue} /> : null}
      </span>
      <input
        className={fieldClass}
        name={name}
        type={type}
        {...(value === undefined ? { defaultValue: defaultValue ?? "" } : { value, onChange })}
        required={required}
        readOnly={readOnly}
        disabled={readOnly}
        inputMode={inputMode}
        maxLength={maxLength}
        pattern={pattern}
        placeholder={placeholder}
        autoComplete={autoComplete}
        title={title}
      />
    </label>
  );
}

export function DateField({
  label,
  name,
  defaultValue,
  required,
  readOnly,
  value,
  onChange,
  hint,
  action,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  required?: boolean;
  readOnly?: boolean;
  value?: string;
  onChange?: (value: string) => void;
  hint?: string;
  action?: ReactNode;
}) {
  const [inner, setInner] = useState(() => toDdMmYyyy(value ?? defaultValue));
  const display = value !== undefined ? toDdMmYyyy(value) : inner;

  function handleChange(next: string) {
    if (value === undefined) setInner(next);
    onChange?.(next);
  }

  return (
    <div className="block space-y-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-start gap-2">
        <FechaDdMmYyyyInput
          name={name}
          value={display}
          onChange={handleChange}
          required={required}
          readOnly={readOnly}
          disabled={readOnly}
          placeholder="DD/MM/AAAA"
          title="Escriba o pegue la fecha: DD/MM/AAAA"
          className={`${fieldClass} min-w-0 flex-1`}
        />
        {action}
      </div>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

export function SelectField({
  label,
  name,
  defaultValue,
  options,
  required,
  disabled,
  allowEmpty,
  value,
  onChange,
  ayuda,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  options: { value: string; label: string }[];
  required?: boolean;
  disabled?: boolean;
  allowEmpty?: boolean;
  value?: string;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  ayuda?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        {label}
        {ayuda ? <AyudaIcono texto={ayuda} /> : null}
      </span>
      <select
        className={fieldClass}
        name={name}
        {...(value === undefined ? { defaultValue: defaultValue ?? "" } : { value, onChange })}
        required={required}
        disabled={disabled}
      >
        {allowEmpty ? <option value="">—</option> : null}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FormSection({
  title,
  hint,
  actions,
  children,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`${panelCardClass} space-y-4 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
          {hint ? <AyudaIcono texto={hint} /> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export { fieldClass };
