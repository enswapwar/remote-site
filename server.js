const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  // 再接続を安定させる設定
  pingTimeout: 10000,
  pingInterval: 5000
});

app.use(express.static(path.join(__dirname, 'public')));

// 接続中の子機リスト { socketId: "子機の名前" }
const children = {};

io.on('connection', (socket) => {
  console.log('接続:', socket.id);

  // 親機が接続・再接続したときに現在のリストを送る
  socket.on('get-children', () => {
    socket.emit('update-children', children);
  });

  // 子機が名前を登録・再登録したとき
  socket.on('register-child', (name) => {
    children[socket.id] = name;
    io.emit('update-children', children);
    console.log(`子機登録: ${name} (${socket.id})`);
  });

  // 親機から指定されたターゲットへ「サイトを開く」命令
  // targetIds が 'ALL' なら全員、配列なら指定されたIDのみ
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
  socket.on('cmd-play-sound', ({ targetIds }) => {
    if (targetIds === 'ALL') {
      Object.keys(children).forEach((id) => {
        io.to(id).emit('do-play-sound');
      });
    } else if (Array.isArray(targetIds)) {
      targetIds.forEach((id) => {
        if (children[id]) io.to(id).emit('do-play-sound');
      });
    }
  });

  // 切断されたとき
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
