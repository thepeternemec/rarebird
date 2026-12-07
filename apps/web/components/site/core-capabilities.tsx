import { CORE_ROUTES } from "@rarebird/contracts";
import { DocsTable } from "./docs-article";

export default function CoreCapabilities() {
  return <DocsTable label="Rarebird’s five public capabilities">
    <table><thead><tr><th>Capability</th><th>MCP tool</th><th>REST API</th></tr></thead>
      <tbody>{CORE_ROUTES.map(route => <tr key={route.tool}>
        <td><strong>{route.title}</strong><br />{route.purpose}</td>
        <td><code>{route.tool}</code></td><td><code>{route.method} {route.path}</code></td>
      </tr>)}</tbody>
    </table>
  </DocsTable>;
}
