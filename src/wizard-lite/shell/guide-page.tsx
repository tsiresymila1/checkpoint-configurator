import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

const STEPS = [
  ["Building", "Type the floor area or the sizes, the clear height, and say if the building is new or existing. A PDF plan can be read too."],
  ["Operation", "Type the positions wanted, the dock doors, the number of products and the pallets in and out a day. Leave empty what you do not know."],
  ["Zoning", "Choose Propose zoning, then Use. Drag an area on the plan to move it."],
  ["Pallets", "Type the pallet in one sentence, for example: 40 x 48 pallets, 60 in high, 2,000 lb. Then choose an elevation."],
  ["Storage layout", "Choose Propose a system, then Use. Columns in red take the place of racks: Look for a better layout tries other ones."],
  ["Budget", "Read the range. A line marked Not priced is not in the total."],
  ["Result", "Read the verdict and what to do next. Download the PDF report, then choose Send to Checkpoint."],
];
const ASK = [
  ["Pallet size and height, load included", "40 x 48 in, 60 in high", "Sets the bays and the number of levels"],
  ["Weight of a loaded pallet", "2,000 lb", "Sets the beams and the truck"],
  ["Number of different products", "700", "Tells if pallets can be stored two deep"],
  ["Pallet positions wanted", "3,600", "The verdict compares the building with it"],
  ["Pallets in and out a day", "350 in, 380 out", "Counts the trucks and the people"],
  ["Dock doors", "12", "Sizes the staging area"],
  ["Clear height, under the lowest pipe or beam", "32 ft", "Sets the number of levels"],
  ["Column spacing, for an existing building", "40 x 40 ft", "Columns can take the place of racks"],
  ["Floor slab: thickness, concrete, and its load limit", "8 in, 4,000 psi, limit from the engineer", "Gives a first look at the load of the racks; an engineer confirms"],
];
const DOES = ["Draws the building, its areas and the racking, on a plan and in 3D", "Counts the positions and compares four ways of storing", "Counts the trucks for the volumes given", "Gives a first budget range and a PDF report"];
const DOES_NOT = ["Give a quote or a final price", "Produce drawings for a permit or an installation", "Check the fire code, the seismic rules or the local by-laws", "Design an automated system"];
const ENGINEER = ["The capacity of the racking, its anchors and its load plates", "The floor slab under the posts", "The structure of the building and its columns", "Sprinklers, exits and the distance to the ceiling"];

const List = ({ title, items }: { title: string; items: string[] }) => <section><h2>{title}</h2><ul>{items.map((x) => <li key={x}>{x}</li>)}</ul></section>;

/** One page to finish a first project without any other help, and to take to a customer. */
export default function GuidePage() {
  return (
    <div className="wl-guide">
      <div className="wl-title">
        <div><h1>Guide</h1><p>From a first call with a customer to a study sent to Checkpoint.</p></div>
        <Button variant="outline" onClick={() => window.print()}><Printer size={16} /> Print</Button>
      </div>
      <section>
        <h2>What to ask the customer</h2>
        <table>
          <thead><tr><th>Ask for</th><th>Example</th><th>Why</th></tr></thead>
          <tbody>{ASK.map(([what, example, why]) => <tr key={what}><td>{what}</td><td>{example}</td><td>{why}</td></tr>)}</tbody>
        </table>
        <p>Nothing is blocked when an answer is missing. The study says what is not known.</p>
      </section>
      <section>
        <h2>The seven steps</h2>
        <p>In My projects, choose New project and give it a name. To look around first, choose Open an example.</p>
        <ol>{STEPS.map(([name, text]) => <li key={name}><b>{name}.</b> {text}</li>)}</ol>
        <p>Each change is saved by itself. A change can also be typed in the bar under the drawing, for example: 10 dock doors.</p>
      </section>
      <div className="wl-guide-lists">
        <List title="What the tool does" items={DOES} />
        <List title="What it does not do" items={DOES_NOT} />
        <List title="What an engineer must confirm" items={ENGINEER} />
      </div>
      <section>
        <h2>If something is wrong</h2>
        <p>Open the project and choose Report a problem in the bar at the top. Checkpoint receives your message with the number of the project.</p>
      </section>
    </div>
  );
}
