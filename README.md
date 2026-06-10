# Marine Wiring Diagram

Interactive marine wiring planner prototype for guided DC system planning.

Open `index.html` in a browser to use the current prototype. The app stores saved plans in local browser storage.

## Current Scope

- Guided battery, distribution, switch panel, and load selection
- Generated high-level wiring diagram
- Hover and click highlighting for circuits and components
- Circuit detail popovers
- Basic validation checklist
- Generic shopping list
- Print-friendly layout

## Product Direction

The diagram is generated from a structured electrical graph: components are nodes, wires are edges, and circuits are grouped paths. This keeps the first version simple while leaving room for wire sizing, voltage drop, ABYC-style validation, multi-bank systems, chargers, solar, shore power, and saved user projects.
