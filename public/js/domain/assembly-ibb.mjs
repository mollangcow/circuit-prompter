// Interactive Bounding Boxes (IBB) on the camera view of the board: one box
// per input or output device of the plan. Which pin each device uses comes
// from the plan, so nothing is registered by hand, and while the device check
// runs each box carries that device's latest reading (Serial-Overlay-Tag).
import {catalogById} from './catalog.mjs';

const typeOf=c=>c.type||c.catalogId;
export const ibbDevices=plan=>plan.components.filter(c=>['input','output'].includes(catalogById[typeOf(c)]?.role));
