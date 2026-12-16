# Configurator: the three agents

Decided with the client on 16 December 2026. A first version of the chain runs in the browser, by rules only
(`agents/pipeline.ts`, "Propose a design" in the configurator): no language model decides anything yet.

| Agent | Input | Output | Decides |
| --- | --- | --- | --- |
| Analyser | client files, inventory, site | `ClientBrief` | nothing on the rack |
| Designer | `ClientBrief` | `DesignProposal` | layout, pallets, levels, frame height and depth, decking, guards |
| Engineering | `DesignProposal` | `EngineeringReport` | steel family, connection, posts, beams, bracing, cross tie, plates, anchors |

The report's `requiredChanges` go back to the Designer until the verdict is `pass`.

## Code (`src/features/system-configurator/`)

- `domain/` – pure functions, no screen: `catalog` (materials), `compatibility` (what goes with what), `config`
  (defaults, old saves), `geometry` (dimensions), `bom`, `parameters` (order, choices, owner), `evaluate` (entry point).
- `engineering/` – `capacity`, `decisions`, `checks`. Rules of thumb today: this is what the Engineering agent replaces.
- `agents/` – `contracts` (the objects above) and `tools` (`listParameters`, `applyChanges`, `reviewConfiguration`).
- `configurator.ts` – 3D view and editing only; it reads the model and holds no business rule.

A new material or incompatibility is written once, in `catalog.ts` or `compatibility.ts`: the form, the saves, the
agents and the drawing follow.

## To decide before building the agents

- Where they run. `domain/` is TypeScript and the existing agents are Python (`backend/features/chat`): either the
  tools run in the browser, like the current UI actions, or the backend calls them through Node.
- The load tables and seismic method of the Engineering agent. Current capacities are assumptions.
