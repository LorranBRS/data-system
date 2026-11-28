// Utilitários para montar SQL com segurança (identificadores e literais)

export const qi = (name: string) => '"' + String(name).replace(/"/g, '""') + '"';

export const ql = (value: unknown): string => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return "'" + String(value).replace(/'/g, "''") + "'";
};

/** Literal "inteligente": número se parecer número, senão texto */
export const qlAuto = (value: string): string => {
  const v = value.trim();
  if (v !== '' && /^-?\d+(\.\d+)?$/.test(v)) return v;
  if (/^(true|false)$/i.test(v)) return v.toUpperCase();
  return ql(value);
};

export const col = (table: string, column: string) => `${qi(table)}.${qi(column)}`;

export const isNumericType = (t: string) =>
  /^(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|REAL|DOUBLE|DECIMAL)/i.test(t);

export const isDateType = (t: string) => /^(DATE|TIMESTAMP)/i.test(t);

export const isTextType = (t: string) => /^(VARCHAR|TEXT|STRING)/i.test(t);

export const typeLabel = (t: string) => {
  if (isNumericType(t)) return /INT/i.test(t) ? '123' : '1.2';
  if (/^DATE$/i.test(t)) return 'Data';
  if (/^TIMESTAMP/i.test(t)) return 'Data/hora';
  if (/^BOOL/i.test(t)) return 'V/F';
  return 'ABC';
};
