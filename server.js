const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  pingTimeout: 10000,
  pingInterval: 5000,
  maxHttpBufferSize: 1e7 // 最大10MBまでの音声アップロードを許可
});

app.use(express.static(path.join(__dirname, 'public')));

// 接続中の子機リスト { socketId: "子機の名前" }
const children = {};

// アップロードされた音声リスト [{ id, name, data }]
// 先頭が最新、末尾が最後（一番古い）
const sounds = [];

// 親機向けに音声一覧（データ本体を除いた軽量なリスト）を返すヘルパー
function getSoundList() {
  return sounds.map(s => ({ id: s.id, name: s.name }));
}

io.on('connection', (socket) => {
  console.log('接続:', socket.id);

  // 親機が接続・再接続したときに現在のリストを送る
  socket.on('get-children', () => {
    socket.emit('update-children', children);
    socket.emit('update-sounds', getSoundList());
  });

  // 子機が名前を登録・再登録したとき
  socket.on('register-child', (name) => {
    children[socket.id] = name;
    io.emit('update-children', children);
    console.log(`子機登録: ${name} (${socket.id})`);
  });

  // 親機から音声ファイルがアップロードされたとき
  socket.on('upload-sound', ({ name, data }) => {
    const newSound = {
      id: Date.now().toString(),
      name: name || '音声',
      data: data // DataURL (Base64)
    };
    // 先頭に追加
    sounds.unshift(newSound);

    // 3個以上になった場合、最後の（一番古い）ものを削除
    while (sounds.length >= 3) {
      sounds.pop();
    }

    io.emit('update-sounds', getSoundList());
  });

  // 親機から指定されたターゲットへ「サイトを開く」命令
  socket.on('cmd-open-url', ({ targetIds, url }) => {
    if (targetIds === 'ALL') {
      Object.keys(children).forEach((id) => {
        io.to(id).emit('do-open-url', url);
      });
    } else if (Array.isArray(targetIds)) {
      targetIds.forEach((id) => {
        if (children[id]) io.to(id).emit('do-open-url', url);
      });
    }
  });

  // 親機から指定されたターゲットへ「音を鳴らす」命令
  socket.on('cmd-play-sound', ({ targetIds, soundId }) => {
    const sound = sounds.find(s => s.id === soundId);
    const payload = sound ? { name: sound.name, data: sound.data } : null;

    if (targetIds === 'ALL') {
      Object.keys(children).forEach((id) => {
        io.to(id).emit('do-play-sound', payload);
      });
    } else if (Array.isArray(targetIds)) {
      targetIds.forEach((id) => {
        if (children[id]) io.to(id).emit('do-play-sound', payload);
      });
    }
  });

  socket.on('disconnect', (reason) => {
    if (children[socket.id]) {
      console.log(`子機切断: ${children[socket.id]} (${reason})`);
      delete children[socket.id];
      io.emit('update-children', children);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
