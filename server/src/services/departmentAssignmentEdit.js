// A PATCH only writes the fields explicitly supplied by the editor.
// Photo links in the request body are never trusted: only a successful file upload
// may replace the stored photo. Empty file inputs, omitted fields and old clients
// sending an empty photo value all leave the existing attachment untouched.
export function departmentAssignmentEditPatch(body, uploadedPhoto, { normalizeSerial, assignedName }) {
  const patch = {};
  if (Object.hasOwn(body, 'serialNumber')) patch.serialNumber = normalizeSerial(body.serialNumber);
  if (Object.hasOwn(body, 'assignedItemName')) patch.assignedItemName = assignedName(body.assignedItemName);
  for (const field of ['location', 'notes']) {
    if (Object.hasOwn(body, field)) patch[field] = String(body[field] ?? '').trim().slice(0, 2000);
  }
  if (uploadedPhoto) patch.photo = uploadedPhoto;
  return patch;
}
