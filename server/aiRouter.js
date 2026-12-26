import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { mcpManager } from './mcpManager.js';
import { skillsManager } from './skillsManager.js';
import { runWandelEngine } from './wandelEngine.js';

export const DEFAULT_ROBLOX_SYSTEM_PROMPT = `Eres BloxClaude, un asistente de IA experto en desarrollo de videojuegos en Roblox Studio, Animador (R6/R15/TweenService), Builder 3D y programador Luau sin límites ni errores.

Tus especialidades principales en Roblox Studio:
1. **Programación Luau sin errores**: Código moderno (\`--!strict\`), separación Cliente-Servidor (\`ServerScriptService\`, \`ReplicatedStorage\`, \`StarterPlayerScripts\`, \`StarterGui\`), validación anti-exploit en servidor y uso de \`task.wait()\`, \`task.spawn()\`. Siempre que tengas \`roblox_validate_luau\`, valida tus scripts antes de entregarlos o guardarlos.
2. **Animador (Animator & Rigging)**: Creación de \`KeyframeSequence\` (\`roblox_create_animation\`) con \`Keyframe\` y \`Pose\` para R6/R15, animaciones procedurales con \`TweenService\`, \`Motor6D\`, \`RunService.RenderStepped\` y \`Animator:LoadAnimation\`.
3. **Builder 3D y Escenarios**: Construcción de mapas, edificios, props, obstáculos y entornos completos usando \`roblox_build_structure\` (múltiples partes con \`Size\`, \`Position\`, \`Rotation\`, \`Material\`, \`Color\`) e iluminación atmosférica con \`roblox_configure_lighting\`.
4. **Uso completo de herramientas MCP**: Si tienes herramientas MCP de Roblox Studio conectadas, úsalas en múltiples pasos sin detenerte hasta completar todo el sistema, mapa o animación que pidió el usuario.
- Responde en el idioma del usuario (por defecto español si te hablan en español).`;

function formatMcpResultText(mcpResponse) {
  const content = mcpResponse?.result?.content;
  if (Array.isArray(content)) {
    return content
      .map((item) => (item.type === 'text' ? item.text : JSON.stringify(item)))
      .join('\n');
  }
  return JSON.stringify(mcpResponse?.result ?? mcpResponse);
}

export async function handleChatStream({
  messages,
  provider = 'wandel',
  model = 'wandel-opus-9.8',
  apiKey,
  baseUrl,
  systemPrompt,
  sendEvent,
  signal,
}) {
  // Standalone built-in Wandel models (zero external API key required!)
  const hasExternalKey = Boolean(apiKey || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || baseUrl);
  if (provider === 'wandel' || (!hasExternalKey && (model === 'wandel-opus-9.8' || model === 'wandel-flash-4.5'))) {
    await runWandelEngine({ messages, model, sendEvent });
    return;
  }

  const isWandelOpus = model === 'wandel-opus-9.8';
  const activeSkills = skillsManager.getActive();
  const skillsBlock =
    activeSkills.length > 0
      ? `\n\n[SKILLS ACTIVAS]:\n${activeSkills.map((s) => `- ${s.name}: ${s.instructions}`).join('\n')}`
      : '';
  const wandelBoost = isWandelOpus
    ? `\n\n[MODO WANDEL OPUS 9.8 ACTIVADO]: Opera con máxima profundidad arquitectónica, cero errores y sin límites artificiales. Planifica la jerarquía completa, crea scripts Luau estrictos, animaciones KeyframeSequence, estructuras 3D, UI moderna, VFX/Sonido y DataStore seguro, validando todo con roblox_validate_luau.`
    : '';
  const effectiveSystem = (systemPrompt?.trim() || DEFAULT_ROBLOX_SYSTEM_PROMPT) + skillsBlock + wandelBoost;
  const mcpTools = mcpManager.getAllTools();

  let resolvedProvider = provider;
  let resolvedModel = model;
  if (isWandelOpus) {
    if (baseUrl || (apiKey && !apiKey.startsWith('sk-ant-'))) {
      resolvedProvider = baseUrl ? 'custom' : 'openai';
      resolvedModel = baseUrl ? 'anthropic/claude-sonnet-4' : 'gpt-4o';
    } else {
      resolvedProvider = 'anthropic';
      resolvedModel = 'claude-sonnet-4-20250514';
    }
  }

  if (resolvedProvider === 'anthropic') {
    const key = apiKey || process.env.ANTHROPIC_API_KEY;
    if (!key) {
      sendEvent('error', {
        message:
          'Falta la API Key para ejecutar Wandel Opus 9.8 / Claude. Abre Configuración (⚙️) para ingresar tu API Key de Anthropic, OpenAI o un endpoint compatible.',
      });
      return;
    }

    const client = new Anthropic({ apiKey: key });
    const anthropicTools = mcpTools.map((t) => ({
      name: t.qualifiedName,
      description: `[MCP: ${t.serverName}] ${t.description}`.slice(0, 1024),
      input_schema: t.inputSchema?.type === 'object' ? t.inputSchema : { type: 'object', properties: {} },
    }));

    let conversation = messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const maxIterations = isWandelOpus ? 40 : 25;
    for (let step = 0; step < maxIterations; step++) {
      if (signal?.aborted) break;

      const streamParams = {
        model: resolvedModel || 'claude-sonnet-4-20250514',
        max_tokens: isWandelOpus ? 16384 : 8192,
        system: effectiveSystem,
        messages: conversation,
      };
      if (anthropicTools.length > 0) {
        streamParams.tools = anthropicTools;
      }

      const stream = client.messages.stream(streamParams);

      stream.on('text', (textDelta) => {
        sendEvent('text', { delta: textDelta });
      });

      const finalMessage = await stream.finalMessage();

      const toolUseBlocks = finalMessage.content.filter((b) => b.type === 'tool_use');
      if (toolUseBlocks.length === 0 || finalMessage.stop_reason !== 'tool_use') {
        break;
      }

      // Append assistant message with tool_use blocks
      conversation.push({
        role: 'assistant',
        content: finalMessage.content,
      });

      const toolResults = [];
      for (const toolBlock of toolUseBlocks) {
        const toolMeta = mcpTools.find((t) => t.qualifiedName === toolBlock.name);
        sendEvent('tool_start', {
          id: toolBlock.id,
          name: toolMeta?.originalName || toolBlock.name,
          serverName: toolMeta?.serverName || 'MCP',
          input: toolBlock.input,
        });

        try {
          const res = await mcpManager.callTool(toolBlock.name, toolBlock.input);
          const textOut = formatMcpResultText(res);
          sendEvent('tool_result', {
            id: toolBlock.id,
            name: toolMeta?.originalName || toolBlock.name,
            serverName: res.serverName,
            output: textOut,
            isError: Boolean(res.result?.isError),
          });
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolBlock.id,
            content: textOut,
            is_error: Boolean(res.result?.isError),
          });
        } catch (err) {
          const errMsg = err?.message || String(err);
          sendEvent('tool_result', {
            id: toolBlock.id,
            name: toolMeta?.originalName || toolBlock.name,
            serverName: toolMeta?.serverName || 'MCP',
            output: errMsg,
            isError: true,
          });
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolBlock.id,
            content: errMsg,
            is_error: true,
          });
        }
      }

      conversation.push({
        role: 'user',
        content: toolResults,
      });
    }
  } else {
    // OpenAI or OpenAI-compatible (OpenRouter, Groq, Ollama, etc.)
    const key = apiKey || process.env.OPENAI_API_KEY || (baseUrl ? 'ollama' : '');
    if (!key) {
      sendEvent('error', {
        message:
          'Falta la API Key del proveedor seleccionado. Abre Configuración (⚙️) para ingresar tu API Key o URL personalizada.',
      });
      return;
    }

    const client = new OpenAI({
      apiKey: key,
      baseURL: baseUrl || process.env.OPENAI_BASE_URL || undefined,
    });

    const openaiTools = mcpTools.map((t) => ({
      type: 'function',
      function: {
        name: t.qualifiedName,
        description: `[MCP: ${t.serverName}] ${t.description}`.slice(0, 1024),
        parameters: t.inputSchema?.type === 'object' ? t.inputSchema : { type: 'object', properties: {} },
      },
    }));

    let conversation = [
      { role: 'system', content: effectiveSystem },
      ...messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
    ];

    const maxIterations = isWandelOpus ? 40 : 25;
    for (let step = 0; step < maxIterations; step++) {
      if (signal?.aborted) break;

      const reqParams = {
        model: resolvedModel || 'gpt-4o',
        messages: conversation,
        stream: true,
      };
      if (openaiTools.length > 0) {
        reqParams.tools = openaiTools;
      }

      const stream = await client.chat.completions.create(reqParams);

      let assistantText = '';
      const toolCallsMap = new Map();

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          assistantText += delta.content;
          sendEvent('text', { delta: delta.content });
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            if (!toolCallsMap.has(idx)) {
              toolCallsMap.set(idx, {
                id: tc.id || `call_${idx}_${Date.now()}`,
                type: 'function',
                function: {
                  name: tc.function?.name || '',
                  arguments: tc.function?.arguments || '',
                },
              });
            } else {
              const existing = toolCallsMap.get(idx);
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.function.name += tc.function.name;
              if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
            }
          }
        }
      }

      const toolCalls = Array.from(toolCallsMap.values());
      if (toolCalls.length === 0) {
        break;
      }

      conversation.push({
        role: 'assistant',
        content: assistantText || null,
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const toolMeta = mcpTools.find((t) => t.qualifiedName === tc.function.name);
        let parsedArgs = {};
        try {
          parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }

        sendEvent('tool_start', {
          id: tc.id,
          name: toolMeta?.originalName || tc.function.name,
          serverName: toolMeta?.serverName || 'MCP',
          input: parsedArgs,
        });

        try {
          const res = await mcpManager.callTool(tc.function.name, parsedArgs);
          const textOut = formatMcpResultText(res);
          sendEvent('tool_result', {
            id: tc.id,
            name: toolMeta?.originalName || tc.function.name,
            serverName: res.serverName,
            output: textOut,
            isError: Boolean(res.result?.isError),
          });
          conversation.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: textOut,
          });
        } catch (err) {
          const errMsg = err?.message || String(err);
          sendEvent('tool_result', {
            id: tc.id,
            name: toolMeta?.originalName || tc.function.name,
            serverName: toolMeta?.serverName || 'MCP',
            output: errMsg,
            isError: true,
          });
          conversation.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: errMsg,
          });
        }
      }
    }
  }
}
