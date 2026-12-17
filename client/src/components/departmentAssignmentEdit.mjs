// Keep the four editable text fields in the multipart request, including an
// unchanged serial. Older deployed API versions require a serial on every edit
// and default omitted notes/location to empty. Never submit a photo URL or an
// empty file input: that could clear the existing attachment.
export function departmentAssignmentEditFormData(form, photo = null) {
  const payload = new FormData();
  for (const key of ['serialNumber', 'assignedItemName', 'location', 'notes']) {
    payload.append(key, String(form[key] ?? ''));
  }
  if (photo) payload.append('photo', photo);
  return payload;
}
