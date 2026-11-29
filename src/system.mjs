import {readSource} from '../support/sources.mjs';
import {createRegistry} from './registry.mjs';
import {createBoard} from './board.mjs';
import {createDesk} from './desk.mjs';
import {createResourceServer} from './resource.mjs';
import {ownerView, instructorPortal} from './views.mjs';

// 组合各模块。默认读取 data/ 下的交换资料，也可注入等形资料用于测试。
export async function loadSystem({registration, boards} = {}) {
  const registrationData = registration ?? (await readSource('registration'));
  const boardsData = boards ?? (await readSource('boards'));

  const registry = createRegistry(registrationData);
  const board = createBoard(boardsData, registry);
  const desk = createDesk({registry, board});
  const resource = createResourceServer({board, desk});

  return {
    registry,
    board,
    desk,
    resource,
    ownerView: (time) => ownerView({board, desk, time}),
    portal: (instructor, time) => instructorPortal({registry, board, desk, instructor, time}),
  };
}
