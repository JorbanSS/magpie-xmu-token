import Foundation
import Security

// One immutable generic password per version. Secrets travel only on pipes.
func fail() -> Never { exit(1) }
let args = CommandLine.arguments
guard args.count == 3, UUID(uuidString: args[2]) != nil else { fail() }
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "Magpie XMU Token",
    kSecAttrAccount as String: args[2],
]
switch args[1] {
case "add":
    let secret = FileHandle.standardInput.readDataToEndOfFile()
    guard !secret.isEmpty else { fail() }
    var item = query
    item[kSecValueData as String] = secret
    guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { fail() }
case "read":
    var search = query
    search[kSecReturnData as String] = true
    var result: CFTypeRef?
    guard SecItemCopyMatching(search as CFDictionary, &result) == errSecSuccess,
          let secret = result as? Data else { fail() }
    FileHandle.standardOutput.write(secret)
case "remove":
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { fail() }
default:
    fail()
}
