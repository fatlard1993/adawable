import { Page } from '@vanilla-bean/components';

import { letIn } from './unlock';

import '@vanilla-bean/components/app/reloadOnBuild';

await letIn();
const { default: router } = await import('./router');
new Page({ appendTo: document.body, append: router });
