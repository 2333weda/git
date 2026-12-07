/**
 * 接口地址配置。
 *
 * - 电脑上开发者工具调试：用 127.0.0.1
 * - 手机真机预览：改成电脑的局域网 IP（例如 192.168.0.100），并保证手机与电脑在同一个 Wi-Fi
 *
 * 查看电脑局域网 IP：Windows 执行 ipconfig，找「无线局域网适配器 / 以太网」的 IPv4 地址。
 */
const HOST = '192.168.0.100';
const PORT = 3000;

module.exports = {
  BASE: `http://${HOST}:${PORT}/api/v1`,
};
