import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { markdown } from '../lib/component-map';
it('writes docs/COMPONENT_MAP.md', () => writeFileSync('docs/COMPONENT_MAP.md', markdown()));
