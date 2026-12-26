# BloxClaude Studio — IA estilo Claude con MCP para Roblox Studio

Asistente de IA estilo **Claude** diseñado específicamente para crear videojuegos en **Roblox Studio (Luau)**, con cliente **MCP (Model Context Protocol)** integrado que soporta servidores remotos (HTTP/SSE con **Token Bearer**), servidores locales (Stdio) y un **Servidor MCP de Roblox Studio incluido**.

## Características principales

- **Interfaz estilo Claude**: Tema oscuro (*Charcoal*) y claro (*Parchment*), historial de conversaciones, streaming en tiempo real y panel lateral de **Artefactos** para scripts Luau.
- **Cliente MCP completo (`@modelcontextprotocol/sdk`)**:
  - Conecta servidores MCP por **HTTP / Streamable**, **SSE** o **Stdio**.
  - Soporte integrado para **Token del Servidor MCP** (`Authorization: Bearer <token>` o `MCP_TOKEN`), opcional según lo requiera tu servidor.
  - Ejecución automática de herramientas MCP durante el chat con tarjetas desplegables de inspección.
- **Enfocado en Roblox Studio**:
  - System prompt especializado en arquitectura Cliente-Servidor (`ServerScriptService`, `ReplicatedStorage`, `StarterPlayerScripts`, `StarterGui`), seguridad en `RemoteEvent`s y Luau moderno (`--!strict`).
  - **Servidor MCP de Roblox Studio integrado** (`server/roblox-mcp/server.js`) con 7 herramientas (`roblox_get_studio_status`, `roblox_get_hierarchy`, `roblox_create_script`, `roblox_read_script`, `roblox_create_instance`, `roblox_delete_instance`, `roblox_export_rbxmx`).
  - **Plugin para Roblox Studio** (`roblox-plugin/BloxClaudeBridge.luau`) para conectar tu instancia en vivo de Roblox Studio.

## Instalación y uso

```bash
npm install
npm run dev
```

Abre `http://localhost:5173` en tu navegador.

1. Haz clic en **Configuración IA (⚙️)** para ingresar tu API Key de **Anthropic (Claude)**, **OpenAI** o un proveedor compatible.
2. Haz clic en **Servidores MCP** para ver las herramientas de Roblox Studio ya conectadas o agregar otro servidor MCP (con su URL y Token si es necesario).
3. Para conectar **Roblox Studio en vivo**, descarga `roblox-plugin/BloxClaudeBridge.luau` desde el modal de MCP, colócalo en la carpeta de Plugins de Roblox Studio y activa *Allow HTTP Requests* en *Game Settings -> Security*.
