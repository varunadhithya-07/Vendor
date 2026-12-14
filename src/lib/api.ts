
const AUTH_TOKEN_KEY = 'vendorpulse_auth_token';

export function setAuthToken(
  token: string | null,
  _mode?: 'session' | null,
) {
  if (typeof window === 'undefined') return;

  if (token) {
    sessionStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;

  return sessionStorage.getItem(AUTH_TOKEN_KEY);
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getAuthToken();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (
    typeof init.body === 'string' &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
  });

  const text = await res.text();

  let data: Record<string, unknown> = {};

  try {
    data = text
      ? (JSON.parse(text) as Record<string, unknown>)
      : {};
  } catch {
    data = {
      error: text || 'Unexpected server response',
    };
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;

    const err = new Error(message) as Error & {
      code?: string;
      status?: number;
    };

    err.code =
      typeof data.code === 'string'
        ? data.code
        : undefined;

    err.status = res.status;

    throw err;
  }

  return data as T;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function exportToCsv(
  filename: string,
  rows: Array<Record<string, unknown>>,
) {
  if (rows.length === 0) return;

  const headers = Object.keys(rows[0]);

  const csvLines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = String(row[h] ?? '').replace(/"/g, '""');
          return `"${val}"`;
        })
        .join(','),
    ),
  ];

  const blob = new Blob(
    [csvLines.join('\n')],
    { type: 'text/csv;charset=utf-8;' },
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.setAttribute('download', filename);

  document.body.appendChild(link);
  link.click();

  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
