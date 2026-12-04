// File System Access API 的补充类型（TypeScript lib.dom 未包含部分）：
// 目录选择器与句柄权限查询。仅 Chromium 系浏览器支持，调用前需做能力检测。
type FileSystemPermissionMode = 'read' | 'readwrite'

interface FileSystemPermissionDescriptor {
  mode?: FileSystemPermissionMode
}

interface FileSystemDirectoryPickerOptions {
  id?: string
  mode?: FileSystemPermissionMode
  startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos'
}

interface Window {
  showDirectoryPicker(options?: FileSystemDirectoryPickerOptions): Promise<FileSystemDirectoryHandle>
}

interface FileSystemHandle {
  queryPermission(descriptor?: FileSystemPermissionDescriptor): Promise<PermissionState>
  requestPermission(descriptor?: FileSystemPermissionDescriptor): Promise<PermissionState>
}
