// Cấu hình động bọc app.json: thêm tệp Firebase google-services.json (thông báo đẩy Android qua FCM).
// Tệp không đưa lên git: máy này đọc ./google-services.json; bản build EAS lấy từ biến môi trường dạng tệp GOOGLE_SERVICES_JSON.
module.exports = ({ config }) => ({
  ...config,
  android: { ...config.android, googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json" },
});
