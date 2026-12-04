// Booth settings. Safe to edit.
window.BOOTH_CONFIG = {
  // QR downloads: fill in both from a free Cloudinary account
  // (Settings > Upload > add an "unsigned" upload preset).
  cloudinaryCloudName: "di0ndmkvd",
  cloudinaryUploadPreset: "ouicinema",

  // Idle timeouts, in seconds
  timeouts: { rules: 20, pick: 30, preview: 30, share: 60, printing: 25, thanks: 5, camera: 30 },
};
