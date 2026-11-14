import { Page } from '@vanilla-bean/components';

import router from './router';

import '@vanilla-bean/components/app/reloadOnBuild';

new Page({ appendTo: document.body, append: router });
