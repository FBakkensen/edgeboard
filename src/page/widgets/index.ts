// The Widget registry, in screen order: the one place a new Widget is added.
import type { Widget } from '../widget';
import { needsYou } from './needs-you';
import { projects } from './projects';
import { pullRequests } from './pull-requests';
import { workingNow } from './working-now';

export const widgets: Widget[] = [needsYou, workingNow, projects, pullRequests];
