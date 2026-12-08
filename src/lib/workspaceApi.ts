export class WorkspaceApiError extends Error {
  status: number;
  needsReconnect: boolean;
  isChatSetupRequired: boolean;

  constructor(
    message: string,
    status: number,
    options?: { needsReconnect?: boolean; isChatSetupRequired?: boolean },
  ) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
    this.needsReconnect = Boolean(options?.needsReconnect);
    this.isChatSetupRequired = Boolean(options?.isChatSetupRequired);
  }
}

async function workspaceFetch<T>(
  url: string,
  token: string,
  init: RequestInit = {},
  serviceLabel = 'Google Workspace',
): Promise<T> {
  if (!token) {
    throw new WorkspaceApiError(
      'Google Workspace session token is required. Please reconnect your Google account.',
      401,
      { needsReconnect: true },
    );
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const raw = await res.json().catch(() => ({}));
    const apiMessage: string =
      (raw as { error?: { message?: string } })?.error?.message ||
      `${serviceLabel} request failed (${res.status}).`;

    const isAuth = res.status === 401 || res.status === 403;
    const isChatConfig =
      serviceLabel === 'Google Chat' &&
      (res.status === 403 ||
        res.status === 404 ||
        apiMessage.toLowerCase().includes('chat app') ||
        apiMessage.toLowerCase().includes('workspace'));

    throw new WorkspaceApiError(apiMessage, res.status, {
      needsReconnect: res.status === 401 || (isAuth && !isChatConfig),
      isChatSetupRequired: isChatConfig,
    });
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Google Drive & Google Docs (Litigation Drafting & Per-Client Folders)
// ---------------------------------------------------------------------------

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  modifiedTime?: string;
  parents?: string[];
}

export async function ensureClientCaseFolder(
  token: string,
  clientName: string,
  petitionNumber: string,
): Promise<string> {
  const safeFolderName = `DCD Chamber - ${clientName.trim()} (${petitionNumber.trim()})`
    .replace(/'/g, '')
    .slice(0, 120);

  const q = encodeURIComponent(
    `name = '${safeFolderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const existing = await workspaceFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    token,
    {},
    'Google Drive',
  );
  if (existing.files && existing.files.length > 0) {
    return existing.files[0].id;
  }

  const created = await workspaceFetch<{ id: string }>(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        name: safeFolderName,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    },
    'Google Drive',
  );
  return created.id;
}

export async function createLitigationGoogleDoc(
  token: string,
  params: {
    title: string;
    content: string;
    clientName: string;
    clientEmail: string;
    petitionNumber: string;
    draftType: string;
    allowClientEdit: boolean;
  },
): Promise<{
  googleDocId: string;
  googleDocUrl: string;
  driveFolderId: string;
}> {
  const folderId = await ensureClientCaseFolder(
    token,
    params.clientName,
    params.petitionNumber,
  );

  const docTitle = `[${params.petitionNumber}] ${params.draftType} - ${params.title}`.slice(
    0,
    180,
  );

  const docCreated = await workspaceFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    token,
    {
      method: 'POST',
      body: JSON.stringify({ title: docTitle }),
    },
    'Google Docs',
  );

  const initialBody = `${docTitle}\nClient: ${params.clientName} | Chamber No. 4, High Court of Judicature at Allahabad\nAdvocate: Mr. Dinesh Chandra Dwivedi (Roll 10545 · Bar Council of U.P. 5471/2008)\n------------------------------------------------------------\n\n${params.content || 'Draft initialized.'}\n`;

  await workspaceFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docCreated.documentId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: initialBody,
            },
          },
        ],
      }),
    },
    'Google Docs',
  );

  // Move into per-client Google Drive folder
  const meta = await workspaceFetch<{ parents?: string[]; webViewLink?: string }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      docCreated.documentId,
    )}?fields=parents,webViewLink`,
    token,
    {},
    'Google Drive',
  );
  const previousParents = (meta.parents || []).join(',');
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      docCreated.documentId,
    )}?addParents=${encodeURIComponent(folderId)}${
      previousParents ? `&removeParents=${encodeURIComponent(previousParents)}` : ''
    }&fields=id,webViewLink`,
    token,
    { method: 'PATCH', body: JSON.stringify({}) },
    'Google Drive',
  );

  if (params.clientEmail && params.clientEmail.includes('@')) {
    await updateDriveFilePermission(
      token,
      docCreated.documentId,
      params.clientEmail,
      params.allowClientEdit,
    ).catch(() => {
      // Non-fatal if client email is non-Google domain or restricted
    });
  }

  return {
    googleDocId: docCreated.documentId,
    googleDocUrl:
      meta.webViewLink || `https://docs.google.com/document/d/${docCreated.documentId}/edit`,
    driveFolderId: folderId,
  };
}

export async function syncContentToGoogleDoc(
  token: string,
  documentId: string,
  nextContent: string,
): Promise<void> {
  const docJson = await workspaceFetch<{
    body?: { content?: Array<{ endIndex?: number }> };
  }>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    token,
    {},
    'Google Docs',
  );

  const elements = docJson.body?.content || [];
  const lastEnd = elements.reduce((max, el) => Math.max(max, el.endIndex ?? 1), 1);

  const requests: Array<Record<string, unknown>> = [];
  if (lastEnd > 2) {
    requests.push({
      deleteContentRange: {
        range: {
          startIndex: 1,
          endIndex: lastEnd - 1,
        },
      },
    });
  }
  requests.push({
    insertText: {
      location: { index: 1 },
      text: nextContent.endsWith('\n') ? nextContent : `${nextContent}\n`,
    },
  });

  await workspaceFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    },
    'Google Docs',
  );
}

export async function fetchContentFromGoogleDoc(
  token: string,
  documentId: string,
): Promise<{ title: string; content: string }> {
  const docJson = await workspaceFetch<{
    title?: string;
    body?: {
      content?: Array<{
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    token,
    {},
    'Google Docs',
  );

  const chunks: string[] = [];
  for (const block of docJson.body?.content || []) {
    if (block.paragraph?.elements) {
      for (const el of block.paragraph.elements) {
        if (el.textRun?.content) {
          chunks.push(el.textRun.content);
        }
      }
    }
  }
  return {
    title: docJson.title || 'Litigation Draft',
    content: chunks.join('').trim(),
  };
}

export async function updateDriveFilePermission(
  token: string,
  fileId: string,
  clientEmail: string,
  canEdit: boolean,
): Promise<void> {
  const normalized = clientEmail.trim().toLowerCase();
  if (!normalized) return;

  const perms = await workspaceFetch<{
    permissions?: Array<{ id: string; emailAddress?: string; role?: string }>;
  }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId,
    )}/permissions?fields=permissions(id,emailAddress,role)`,
    token,
    {},
    'Google Drive',
  );

  const existing = perms.permissions?.find(
    (p) => p.emailAddress?.toLowerCase() === normalized,
  );
  const targetRole = canEdit ? 'writer' : 'reader';

  if (existing) {
    if (existing.role !== targetRole) {
      await workspaceFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          fileId,
        )}/permissions/${encodeURIComponent(existing.id)}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({ role: targetRole }),
        },
        'Google Drive',
      );
    }
  } else {
    await workspaceFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId,
      )}/permissions?sendNotificationEmail=false`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'user',
          role: targetRole,
          emailAddress: normalized,
        }),
      },
      'Google Drive',
    );
  }
}

export async function searchClientDriveFiles(
  token: string,
  searchTerm: string,
): Promise<DriveFileSummary[]> {
  const cleaned = searchTerm.trim().replace(/'/g, '');
  const q = cleaned
    ? `trashed = false and name contains '${cleaned}'`
    : `trashed = false and (name contains 'DCD Chamber' or mimeType = 'application/vnd.google-apps.document')`;

  const res = await workspaceFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q,
    )}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,mimeType,webViewLink,modifiedTime,parents)`,
    token,
    {},
    'Google Drive',
  );
  return res.files || [];
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' },
    'Google Drive',
  );
}

// ---------------------------------------------------------------------------
// Google Photos (Case Evidence Import via drive.photos.readonly)
// ---------------------------------------------------------------------------

export interface GooglePhotoItem {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  size?: string;
  modifiedTime?: string;
}

export async function listGooglePhotosForEvidence(
  token: string,
  pageSize = 18,
): Promise<GooglePhotoItem[]> {
  const q = encodeURIComponent(
    "trashed = false and (mimeType = 'image/jpeg' or mimeType = 'image/png')",
  );
  const url = `https://www.googleapis.com/drive/v3/files?spaces=photos,drive&q=${q}&orderBy=modifiedTime desc&pageSize=${pageSize}&fields=files(id,name,mimeType,thumbnailLink,size,modifiedTime)`;
  const res = await workspaceFetch<{ files?: GooglePhotoItem[] }>(
    url,
    token,
    {},
    'Google Photos',
  );
  return res.files || [];
}

export async function downloadGooglePhotoAsFile(
  token: string,
  item: GooglePhotoItem,
): Promise<File> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    throw new WorkspaceApiError(
      'Unable to fetch the selected image from Google Photos.',
      res.status,
      { needsReconnect: res.status === 401 },
    );
  }
  const blob = await res.blob();
  const safeName = item.name || `photo_${item.id}.jpg`;
  const mime = item.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
  return new File([blob], safeName, { type: mime });
}

// ---------------------------------------------------------------------------
// Google Meet & Google Calendar (Court Hearings & Conferences)
// ---------------------------------------------------------------------------

export async function createGoogleMeetSpace(token: string): Promise<{
  name: string;
  meetingUri: string;
  meetingCode: string;
}> {
  const res = await workspaceFetch<{
    name?: string;
    meetingUri?: string;
    meetingCode?: string;
  }>(
    'https://meet.googleapis.com/v2/spaces',
    token,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
    'Google Meet',
  );
  if (!res.meetingUri) {
    throw new Error('Google Meet space creation returned no meeting URL.');
  }
  return {
    name: res.name || '',
    meetingUri: res.meetingUri,
    meetingCode: res.meetingCode || '',
  };
}

export async function createCalendarHearingEvent(
  token: string,
  params: {
    summary: string;
    description: string;
    location: string;
    startIso: string;
    durationMinutes?: number;
    attendeeEmail?: string;
    meetUri?: string;
  },
): Promise<{ eventId: string; htmlLink: string; hangoutLink?: string }> {
  const startMs = Date.parse(params.startIso);
  const startDate = Number.isNaN(startMs) ? new Date(Date.now() + 86400000) : new Date(startMs);
  const endDate = new Date(startDate.getTime() + (params.durationMinutes ?? 45) * 60000);

  const attendees =
    params.attendeeEmail && params.attendeeEmail.includes('@')
      ? [{ email: params.attendeeEmail.trim() }]
      : [];

  const body: Record<string, unknown> = {
    summary: params.summary,
    location: params.location,
    description: params.meetUri
      ? `${params.description}\n\nGoogle Meet Room: ${params.meetUri}`
      : params.description,
    start: {
      dateTime: startDate.toISOString(),
      timeZone: 'Asia/Kolkata',
    },
    end: {
      dateTime: endDate.toISOString(),
      timeZone: 'Asia/Kolkata',
    },
    attendees,
  };

  if (!params.meetUri) {
    body.conferenceData = {
      createRequest: {
        requestId: `ahc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const res = await workspaceFetch<{
    id: string;
    htmlLink?: string;
    hangoutLink?: string;
  }>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1',
    token,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    'Google Calendar',
  );

  return {
    eventId: res.id,
    htmlLink: res.htmlLink || '',
    hangoutLink: res.hangoutLink || params.meetUri,
  };
}

// ---------------------------------------------------------------------------
// Google Chat (Spaces & Messaging)
// ---------------------------------------------------------------------------

export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  type?: string;
  spaceType?: string;
}

export interface GoogleChatMessageItem {
  name: string;
  text?: string;
  createTime?: string;
  sender?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
}

export async function listGoogleChatSpaces(token: string): Promise<GoogleChatSpace[]> {
  const res = await workspaceFetch<{ spaces?: GoogleChatSpace[] }>(
    'https://chat.googleapis.com/v1/spaces?pageSize=20',
    token,
    {},
    'Google Chat',
  );
  return res.spaces || [];
}

export async function listGoogleChatMessages(
  token: string,
  spaceName: string,
): Promise<GoogleChatMessageItem[]> {
  const res = await workspaceFetch<{ messages?: GoogleChatMessageItem[] }>(
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=25&orderBy=createTime desc`,
    token,
    {},
    'Google Chat',
  );
  return (res.messages || []).reverse();
}

export async function sendGoogleChatMessage(
  token: string,
  spaceName: string,
  text: string,
): Promise<GoogleChatMessageItem> {
  return workspaceFetch<GoogleChatMessageItem>(
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ text: text.trim() }),
    },
    'Google Chat',
  );
}

// ---------------------------------------------------------------------------
// Google Contacts (People API)
// ---------------------------------------------------------------------------

export interface GoogleContactSummary {
  resourceName: string;
  name: string;
  email: string;
  phone: string;
  organization: string;
}

interface RawPerson {
  resourceName?: string;
  names?: Array<{ displayName?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
}

function mapRawPerson(p: RawPerson): GoogleContactSummary {
  return {
    resourceName: p.resourceName || '',
    name: p.names?.[0]?.displayName || 'Unnamed Contact',
    email: p.emailAddresses?.[0]?.value || '',
    phone: p.phoneNumbers?.[0]?.value || '',
    organization: p.organizations?.[0]?.title || p.organizations?.[0]?.name || '',
  };
}

export async function listOrSearchGoogleContacts(
  token: string,
  query?: string,
): Promise<GoogleContactSummary[]> {
  const trimmed = query?.trim() || '';
  if (trimmed) {
    const res = await workspaceFetch<{ results?: Array<{ person?: RawPerson }> }>(
      `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(
        trimmed,
      )}&readMask=names,emailAddresses,phoneNumbers,organizations&pageSize=20`,
      token,
      {},
      'Google Contacts',
    );
    return (res.results || [])
      .map((r) => (r.person ? mapRawPerson(r.person) : null))
      .filter((x): x is GoogleContactSummary => x !== null);
  }

  const res = await workspaceFetch<{ connections?: RawPerson[] }>(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=25&sortOrder=LAST_MODIFIED_DESCENDING',
    token,
    {},
    'Google Contacts',
  );
  return (res.connections || []).map(mapRawPerson);
}

export async function createGoogleContact(
  token: string,
  params: {
    name: string;
    email?: string;
    phone?: string;
    caseNote?: string;
  },
): Promise<GoogleContactSummary> {
  const parts = params.name.trim().split(/\s+/);
  const givenName = parts[0] || params.name.trim();
  const familyName = parts.slice(1).join(' ');

  const payload: Record<string, unknown> = {
    names: [{ givenName, familyName }],
  };
  if (params.email?.trim()) {
    payload.emailAddresses = [{ value: params.email.trim(), type: 'work' }];
  }
  if (params.phone?.trim()) {
    payload.phoneNumbers = [{ value: params.phone.trim(), type: 'mobile' }];
  }
  if (params.caseNote?.trim()) {
    payload.organizations = [{ name: 'Chamber No. 4 Client', title: params.caseNote.trim() }];
  }

  const created = await workspaceFetch<RawPerson>(
    'https://people.googleapis.com/v1/people:createContact',
    token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Google Contacts',
  );
  return mapRawPerson(created);
}
