# Executor tool inventory

Generated from the registered implementations with `node scripts/generate-tool-inventory.mjs`.

289 tools across 22 categories. Executor-dependent means the implementation runs on the selected runtime and checks its required APIs. The two Windows tools use the optional native relay. Availability is not a claim of live executor compatibility.

| Category | Tools |
| --- | ---: |
| Session & Client | 8 |
| Execution | 18 |
| Diagnostics | 13 |
| Inspection | 15 |
| Signals & Connections | 16 |
| Metatables & Closures | 36 |
| Disassembly & Xrefs | 12 |
| Reverse Engineering | 34 |
| Actions | 10 |
| GUI | 10 |
| Remote Spy | 12 |
| Instrumentation | 8 |
| Actors & Hidden | 26 |
| Memory Scan | 11 |
| Windows | 2 |
| Semantic Search | 3 |
| Filesystem | 10 |
| Crypt | 7 |
| Drawing | 5 |
| Network | 9 |
| Utility | 16 |
| Intelligence | 8 |

| Tool | Category | Execution | Writes state |
| --- | --- | --- | --- |
| `list-clients` | Session & Client | Bridge service | No |
| `select-client` | Session & Client | Bridge service | No |
| `clear-selection` | Session & Client | Bridge service | No |
| `get-active-client` | Session & Client | Bridge service | No |
| `get-players` | Session & Client | Executor | No |
| `get-local-player-info` | Session & Client | Executor | No |
| `discover-character` | Session & Client | Executor | No |
| `get-place-details` | Session & Client | Executor | No |
| `run-luau` | Execution | Executor | Yes |
| `eval-expression` | Execution | Executor | No |
| `execute` | Execution | Executor | Yes |
| `execute-and-wait` | Execution | Executor | Yes |
| `batch-execute` | Execution | Executor | Yes |
| `profile-code` | Execution | Executor | Yes |
| `measure-memory` | Execution | Executor | Yes |
| `run-loop` | Execution | Executor | Yes |
| `run-deferred` | Execution | Executor | Yes |
| `run-with-timeout` | Execution | Executor | Yes |
| `execute-file` | Execution | Executor | Yes |
| `script` | Execution | Executor | Yes |
| `script-fanout` | Execution | Bridge service | Yes |
| `vm-reset` | Execution | Executor | No |
| `playbook-save` | Execution | Bridge service | No |
| `playbook-list` | Execution | Bridge service | No |
| `playbook-run` | Execution | Executor | Yes |
| `playbook-delete` | Execution | Bridge service | Yes |
| `get-executor-info` | Diagnostics | Executor | No |
| `get-game-info` | Diagnostics | Executor | No |
| `test-capabilities` | Diagnostics | Executor | No |
| `get-anticheat-surfaces` | Diagnostics | Executor | No |
| `execution-footprint-audit` | Diagnostics | Executor | No |
| `get-instance-counts` | Diagnostics | Executor | No |
| `get-memory-stats` | Diagnostics | Executor | No |
| `get-render-stats` | Diagnostics | Executor | No |
| `bridge-status` | Diagnostics | Bridge service | No |
| `get-connector-diagnostics` | Diagnostics | Executor | No |
| `session-list` | Diagnostics | Bridge service | No |
| `session-show` | Diagnostics | Bridge service | No |
| `session-replay` | Diagnostics | Bridge service | Yes |
| `get-instance-tree` | Inspection | Executor | No |
| `get-instance-properties` | Inspection | Executor | No |
| `get-script-content` | Inspection | Executor | No |
| `get-console-output` | Inspection | Executor | No |
| `search-instances` | Inspection | Executor | No |
| `script-grep` | Inspection | Executor | No |
| `list-attributes` | Inspection | Executor | No |
| `verify-path-exists` | Inspection | Executor | No |
| `watch-instance-property` | Inspection | Executor | No |
| `list-instance-signals` | Inspection | Executor | No |
| `trace-connection-function` | Inspection | Executor | No |
| `diff-instance-snapshot` | Inspection | Executor | No |
| `discover-player-values` | Inspection | Executor | No |
| `list-signal-connections` | Signals & Connections | Executor | No |
| `get-connection-info` | Signals & Connections | Executor | No |
| `get-signal-arguments` | Signals & Connections | Executor | No |
| `count-signal-connections` | Signals & Connections | Executor | No |
| `get-connection-constants` | Signals & Connections | Executor | No |
| `get-signal-arguments-info` | Signals & Connections | Executor | No |
| `replicate-signal` | Signals & Connections | Executor | Yes |
| `find-instances-with-connections` | Signals & Connections | Executor | No |
| `get-connection-upvalues` | Signals & Connections | Executor | No |
| `can-signal-replicate` | Signals & Connections | Executor | No |
| `fire-connection` | Signals & Connections | Executor | Yes |
| `get-connection-protos` | Signals & Connections | Executor | No |
| `scan-connections-by-source` | Signals & Connections | Executor | No |
| `set-connection-state` | Signals & Connections | Executor | Yes |
| `get-signal-whitelist` | Signals & Connections | Executor | No |
| `fire-signal` | Signals & Connections | Executor | Yes |
| `get-metatable` | Metatables & Closures | Executor | No |
| `get-metamethod` | Metatables & Closures | Executor | No |
| `is-readonly` | Metatables & Closures | Executor | No |
| `compare-instances` | Metatables & Closures | Executor | No |
| `set-metatable-readonly` | Metatables & Closures | Executor | Yes |
| `set-rawmetatable` | Metatables & Closures | Executor | Yes |
| `hook-metamethod` | Metatables & Closures | Executor | Yes |
| `inspect-closure` | Metatables & Closures | Executor | No |
| `get-closure-constants` | Metatables & Closures | Executor | No |
| `get-closure-upvalues` | Metatables & Closures | Executor | No |
| `get-closure-protos` | Metatables & Closures | Executor | No |
| `get-script-closure` | Metatables & Closures | Executor | No |
| `set-closure-upvalue` | Metatables & Closures | Executor | Yes |
| `set-closure-constant` | Metatables & Closures | Executor | Yes |
| `hook-function` | Metatables & Closures | Executor | Yes |
| `get-script-env` | Metatables & Closures | Executor | No |
| `get-function-env` | Metatables & Closures | Executor | No |
| `list-hooks` | Metatables & Closures | Executor | No |
| `restore-hook` | Metatables & Closures | Executor | Yes |
| `closure-capabilities` | Metatables & Closures | Executor | No |
| `check-caller` | Metatables & Closures | Executor | No |
| `clone-function` | Metatables & Closures | Executor | No |
| `get-function-hash` | Metatables & Closures | Executor | No |
| `is-c-closure` | Metatables & Closures | Executor | No |
| `is-l-closure` | Metatables & Closures | Executor | No |
| `is-executor-closure` | Metatables & Closures | Executor | No |
| `is-function-hooked` | Metatables & Closures | Executor | No |
| `is-new-c-closure` | Metatables & Closures | Executor | No |
| `new-c-closure` | Metatables & Closures | Executor | No |
| `new-l-closure` | Metatables & Closures | Executor | No |
| `restore-function` | Metatables & Closures | Executor | Yes |
| `set-stack-hidden` | Metatables & Closures | Executor | Yes |
| `invoke-closure` | Metatables & Closures | Executor | Yes |
| `set-function-env` | Metatables & Closures | Executor | Yes |
| `list-closure-references` | Metatables & Closures | Executor | No |
| `release-closure-reference` | Metatables & Closures | Executor | Yes |
| `list-strings` | Disassembly & Xrefs | Executor | No |
| `find-string-xrefs` | Disassembly & Xrefs | Executor | No |
| `find-global-xrefs` | Disassembly & Xrefs | Executor | No |
| `find-functions-by-complexity` | Disassembly & Xrefs | Executor | No |
| `find-function-xrefs` | Disassembly & Xrefs | Executor | No |
| `find-instance-xrefs` | Disassembly & Xrefs | Executor | No |
| `find-remote-xrefs` | Disassembly & Xrefs | Executor | No |
| `build-call-graph` | Disassembly & Xrefs | Executor | No |
| `disassemble-function` | Disassembly & Xrefs | Executor | No |
| `find-duplicate-functions` | Disassembly & Xrefs | Executor | No |
| `search-bytecode` | Disassembly & Xrefs | Executor | No |
| `find-upvalue-sharing` | Disassembly & Xrefs | Executor | No |
| `list-gc-tables` | Reverse Engineering | Executor | No |
| `list-gc-threads` | Reverse Engineering | Executor | No |
| `list-registry-objects` | Reverse Engineering | Executor | No |
| `inspect-instance-metatable` | Reverse Engineering | Executor | No |
| `list-runtime-modules` | Reverse Engineering | Executor | No |
| `find-module-scripts` | Reverse Engineering | Executor | No |
| `get-module-source` | Reverse Engineering | Executor | No |
| `trace-require-callers` | Reverse Engineering | Executor | No |
| `find-event-connections` | Reverse Engineering | Executor | No |
| `scan-remote-listeners` | Reverse Engineering | Executor | No |
| `find-constants-xref` | Reverse Engineering | Executor | No |
| `find-upvalue-xref` | Reverse Engineering | Executor | No |
| `scan-proto-functions` | Reverse Engineering | Executor | No |
| `get-function-protos` | Reverse Engineering | Executor | No |
| `dump-function-env` | Reverse Engineering | Executor | No |
| `list-global-env-keys` | Reverse Engineering | Executor | No |
| `scan-hook-surfaces` | Reverse Engineering | Executor | No |
| `scan-network-endpoints` | Reverse Engineering | Executor | No |
| `find-path-references` | Reverse Engineering | Executor | No |
| `list-script-actors` | Reverse Engineering | Executor | No |
| `find-bytecode-size-outliers` | Reverse Engineering | Executor | No |
| `scan-closures-by-source` | Reverse Engineering | Executor | No |
| `scan-closures-by-name` | Reverse Engineering | Executor | No |
| `summarize-runtime-surfaces` | Reverse Engineering | Executor | No |
| `list-gc-functions` | Reverse Engineering | Executor | No |
| `lookup-function` | Reverse Engineering | Executor | No |
| `get-function-upvalues` | Reverse Engineering | Executor | No |
| `find-functions-by-constant` | Reverse Engineering | Executor | No |
| `compare-gc-snapshots` | Reverse Engineering | Executor | No |
| `set-instance-property` | Actions | Executor | Yes |
| `set-attribute` | Actions | Executor | Yes |
| `set-properties-bulk` | Actions | Executor | Yes |
| `create-instance` | Actions | Executor | Yes |
| `clone-instance` | Actions | Executor | Yes |
| `destroy-instance` | Actions | Executor | Yes |
| `invoke-method` | Actions | Executor | Yes |
| `fire-remote` | Actions | Executor | Yes |
| `dump-table` | Actions | Executor | No |
| `get-thread-stack` | Actions | Executor | No |
| `list-gui-elements` | GUI | Executor | No |
| `get-gui-text` | GUI | Executor | No |
| `set-gui-text` | GUI | Executor | Yes |
| `click-button` | GUI | Executor | Yes |
| `type-text-box` | GUI | Executor | Yes |
| `fire-proximity-prompt` | GUI | Executor | Yes |
| `fire-click-detector` | GUI | Executor | Yes |
| `press-key` | GUI | Executor | Yes |
| `virtual-input` | GUI | Executor | Yes |
| `camera-control` | GUI | Executor | Yes |
| `list-remotes` | Remote Spy | Executor | No |
| `get-remote-signature` | Remote Spy | Executor | No |
| `monitor-remote` | Remote Spy | Executor | Yes |
| `trace-remote-traffic` | Remote Spy | Executor | Yes |
| `inspect-callbacks` | Remote Spy | Executor | No |
| `ensure-remote-spy` | Remote Spy | Executor | Yes |
| `get-remote-spy-logs` | Remote Spy | Executor | No |
| `clear-remote-spy-logs` | Remote Spy | Executor | Yes |
| `block-remote` | Remote Spy | Executor | Yes |
| `ignore-remote` | Remote Spy | Executor | Yes |
| `remote-spy` | Remote Spy | Executor | Yes |
| `configure-remote-spy` | Remote Spy | Executor | Yes |
| `hook-and-log-function` | Instrumentation | Executor | Yes |
| `call-closure` | Instrumentation | Executor | Yes |
| `count-function-calls` | Instrumentation | Executor | Yes |
| `spoof-function-return` | Instrumentation | Executor | Yes |
| `block-function` | Instrumentation | Executor | Yes |
| `trace-call-durations` | Instrumentation | Executor | Yes |
| `capture-log-output` | Instrumentation | Executor | No |
| `watch-property-changes` | Instrumentation | Executor | No |
| `find-hidden-scripts` | Actors & Hidden | Executor | No |
| `list-actors` | Actors & Hidden | Executor | No |
| `get-nil-instances` | Actors & Hidden | Executor | No |
| `find-running-scripts` | Actors & Hidden | Executor | No |
| `find-hidden-instances` | Actors & Hidden | Executor | No |
| `find-hidden-guis` | Actors & Hidden | Executor | No |
| `summarize-hidden-surfaces` | Actors & Hidden | Executor | No |
| `find-hidden-remotes` | Actors & Hidden | Executor | No |
| `get-actor-details` | Actors & Hidden | Executor | No |
| `find-detached-instances` | Actors & Hidden | Executor | No |
| `actor-capabilities` | Actors & Hidden | Executor | No |
| `run-on-actor` | Actors & Hidden | Executor | Yes |
| `get-lua-state` | Actors & Hidden | Executor | No |
| `get-game-state` | Actors & Hidden | Executor | No |
| `list-lua-states` | Actors & Hidden | Executor | No |
| `new-lua-state-proxy` | Actors & Hidden | Executor | No |
| `get-lua-state-actors` | Actors & Hidden | Executor | No |
| `execute-lua-state` | Actors & Hidden | Executor | Yes |
| `fire-lua-state-event` | Actors & Hidden | Executor | Yes |
| `is-parallel-context` | Actors & Hidden | Executor | No |
| `create-comm-channel` | Actors & Hidden | Executor | Yes |
| `get-comm-channel` | Actors & Hidden | Executor | No |
| `fire-comm-channel` | Actors & Hidden | Executor | Yes |
| `actor-event-monitor` | Actors & Hidden | Executor | Yes |
| `comm-channel-monitor` | Actors & Hidden | Executor | Yes |
| `lua-state-event-monitor` | Actors & Hidden | Executor | Yes |
| `find-tables-by-key` | Memory Scan | Executor | No |
| `scan-number-range` | Memory Scan | Executor | No |
| `read-path-value` | Memory Scan | Executor | No |
| `write-path-value` | Memory Scan | Executor | Yes |
| `find-table-references` | Memory Scan | Executor | No |
| `find-string-in-tables` | Memory Scan | Executor | No |
| `search-gc-value` | Memory Scan | Executor | No |
| `watch-value` | Memory Scan | Executor | No |
| `list-roblox-windows` | Windows | Windows relay | No |
| `screenshot-window` | Windows | Windows relay | No |
| `semantic-search-scripts` | Semantic Search | Executor | No |
| `get-semantic-index-stats` | Semantic Search | Bridge service | No |
| `clear-semantic-index` | Semantic Search | Bridge service | No |
| `read-file` | Filesystem | Executor | No |
| `write-file` | Filesystem | Executor | Yes |
| `append-file` | Filesystem | Executor | Yes |
| `list-files` | Filesystem | Executor | No |
| `make-folder` | Filesystem | Executor | Yes |
| `delete-file` | Filesystem | Executor | Yes |
| `delete-folder` | Filesystem | Executor | Yes |
| `file-exists` | Filesystem | Executor | No |
| `load-file` | Filesystem | Executor | No |
| `get-custom-asset` | Filesystem | Executor | Yes |
| `crypt-base64-encode` | Crypt | Executor | No |
| `crypt-base64-decode` | Crypt | Executor | No |
| `crypt-hash` | Crypt | Executor | No |
| `crypt-encrypt` | Crypt | Executor | No |
| `crypt-decrypt` | Crypt | Executor | No |
| `crypt-generate-key` | Crypt | Executor | No |
| `crypt-generate-bytes` | Crypt | Executor | No |
| `draw-create` | Drawing | Executor | Yes |
| `draw-update` | Drawing | Executor | Yes |
| `draw-remove` | Drawing | Executor | Yes |
| `draw-clear` | Drawing | Executor | Yes |
| `list-drawings` | Drawing | Executor | No |
| `filter-gc` | Reverse Engineering | Executor | No |
| `get-call-stack` | Reverse Engineering | Executor | No |
| `get-stack` | Reverse Engineering | Executor | No |
| `get-hidden-ui` | Inspection | Executor | No |
| `list-rendered-instances` | Inspection | Executor | No |
| `cache-invalidate` | Memory Scan | Executor | Yes |
| `cache-is-cached` | Memory Scan | Executor | No |
| `cache-replace` | Memory Scan | Executor | Yes |
| `get-script-bytecode` | Reverse Engineering | Executor | No |
| `get-script-hash` | Reverse Engineering | Executor | No |
| `packet-spy` | Network | Executor | Yes |
| `send-packet` | Network | Executor | Yes |
| `block-packets` | Network | Executor | Yes |
| `http-request` | Network | Executor | Yes |
| `ws-connect` | Network | Executor | Yes |
| `ws-send` | Network | Executor | Yes |
| `ws-receive` | Network | Executor | No |
| `ws-close` | Network | Executor | Yes |
| `ws-list` | Network | Executor | No |
| `get-fast-flag` | Utility | Executor | No |
| `set-fast-flag` | Utility | Executor | Yes |
| `get-fps-cap` | Utility | Executor | No |
| `set-fps-cap` | Utility | Executor | Yes |
| `get-hwid` | Utility | Executor | No |
| `set-clipboard` | Utility | Executor | Yes |
| `queue-on-teleport` | Utility | Executor | Yes |
| `clear-queue-on-teleport` | Utility | Executor | Yes |
| `save-instance` | Utility | Executor | Yes |
| `message-box` | Utility | Executor | Yes |
| `tool-schema` | Utility | Bridge service | No |
| `tool-plan` | Utility | Bridge service | No |
| `agent-context` | Utility | Bridge service | No |
| `agent-run` | Utility | Bridge service | Yes |
| `agent-memory` | Utility | Bridge service | No |
| `tool-quality-audit` | Utility | Bridge service | No |
| `observe-world` | Intelligence | Executor | No |
| `resolve-entity` | Intelligence | Executor | No |
| `smart-task` | Intelligence | Bridge service | Yes |
| `assert-state` | Intelligence | Executor | No |
| `explain-failure` | Intelligence | Bridge service | No |
| `state-transaction` | Intelligence | Executor | Yes |
| `teach-mode` | Intelligence | Executor | Yes |
| `world-delta` | Intelligence | Executor | Yes |

Use `{ "action": "tools", "name": "tool-name" }` for the exact input schema and requirements.
