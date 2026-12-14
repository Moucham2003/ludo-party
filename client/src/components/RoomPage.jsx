import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, Eye, Headphones, Loader2, MessageCircle, Mic, MicOff, PhoneOff, Settings, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { navigate } from '../lib/router.js';
import { getSocket, request } from '../lib/socket.js';
import { lastRoom, profileStore, sessionToken, settingsStore, toast, useStore } from '../lib/store.js';
import { sfx } from '../lib/sound.js';
import { Loader, Modal } from './ui.jsx';
import GameView from './GameView.jsx';
import Lobby, { copyInvite } from './Lobby.jsx';
import ChatPanel from './ChatPanel.jsx';

const SettingsModal = lazy(() => import('./HomeModals.jsx').then((m) => ({ default: m.SettingsModal })));

// Delay leaving so a quick remount (React StrictMode, fast refresh) does not drop the seat.
let pendingLeave = null;

function useIsDesktop() {
  const [desk, setDesk] = useState(() => matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = matchMedia('(min-width: 1024px)');
    const on = () => setDesk(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desk;
}

function VoiceControls({ state, onJoin, onLeave, onMute }) {
  if (state.status === 'idle' || state.status === 'error')
    return (
      <button className="btn btn-soft !py-2 !px-3 text-sm" onClick={onJoin} aria-label="Join voice chat" title="Join voice chat">
        <Headphones size={17} /> <span className="hidden sm:inline">Voice</span>
      </button>
    );
  if (state.status === 'connecting')
    return (
      <span className="chip !py-2">
        <Loader2 size={14} className="animate-spin" /> Voice…
      </span>
    );
  return (
    <div className="flex items-center gap-1 rounded-2xl p-1 glass" role="group" aria-label="Voice chat">
      <span className="hidden sm:flex items-center gap-1 text-xs font-extrabold px-1.5" title={`${state.connected}/${state.peers} peers connected`}>
        <span className={`w-2 h-2 rounded-full ${state.peers === 0 || state.connected === state.peers ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'}`} />
        {state.peers === 0 ? 'Only you' : `${state.connected + 1} in voice`}
      </span>
      <button className="icon-btn !w-9 !h-9" onClick={onMute} aria-label={state.muted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={state.muted}>
        {state.muted ? <MicOff size={17} className="text-rose-500" /> : <Mic size={17} className="text-emerald-500" />}
      </button>
      <button className="icon-btn !w-9 !h-9" onClick={onLeave} aria-label="Leave voice chat">
        <PhoneOff size={17} className="text-rose-500" />
      </button>
    </div>
  );
}

export default function RoomPage({ roomId }) {
  const profile = useStore(profileStore);
  const settings = useStore(settingsStore);
  const isDesktop = useIsDesktop();
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null);
  const [me, setMe] = useState({ pid: null, role: null });
  const [chat, setChat] = useState([]);
  const [online, setOnline] = useState(true);
  const [reactions, setReactions] = useState([]);
  const [liveVoice, setLiveVoice] = useState({});
  const [voiceState, setVoiceState] = useState({ status: 'idle', muted: false, peers: 0, connected: 0 });
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const offset = useRef(0);
  const voiceRef = useRef(null);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen || isDesktop;
  const myPidRef = useRef(null);
  myPidRef.current = me.pid;
  const roomRef = useRef(null);
  roomRef.current = room;

  // ---------------------------------------------------------------- socket lifecycle
  useEffect(() => {
    if (pendingLeave?.roomId === roomId) {
      clearTimeout(pendingLeave.timer);
      pendingLeave = null;
    }
    let socket;
    let alive = true;
    const join = async () => {
      const p = profileStore.get();
      const res = await request('room:join', { roomId, token: sessionToken(), profile: { name: p.name, avatar: p.avatar } });
      if (!alive) return;
      if (res.error) {
        setError(res.error);
        if (lastRoom.get()?.id === roomId) lastRoom.clear();
        return;
      }
      setError(null);
      setMe({ pid: res.pid, role: res.role });
      setChat(res.chat || []);
      if (res.role === 'player') lastRoom.set(roomId);
    };
    const h = {
      'room:state': (s) => {
        if (s.id !== roomId) return;
        offset.current = s.now - Date.now();
        setRoom(s);
      },
      'chat:message': (m) => {
        setChat((c) => [...c.slice(-80), m]);
        if (m.kind !== 'system' && m.pid !== myPidRef.current) {
          sfx.pop();
          if (!chatOpenRef.current) {
            setUnread((u) => u + 1);
            toast(`💬 ${m.name}: ${m.text}`, 2200);
          }
        }
      },
      reaction: (r) => {
        const seat = roomRef.current?.seatPids?.indexOf(r.from);
        const key = Math.random();
        sfx.blip();
        setReactions((list) => [...list.slice(-6), { seat: seat >= 0 ? seat : null, emoji: r.emoji, name: r.name, key }]);
        setTimeout(() => setReactions((list) => list.filter((x) => x.key !== key)), 2200);
      },
      'voice:state': (v) => setLiveVoice((m) => ({ ...m, [v.id]: v })),
      'room:kicked': () => {
        toast('You were removed from the room');
        lastRoom.clear();
        navigate('/');
      },
      'room:replaced': () => setError('This room was opened in another tab or window.'),
      connect: () => {
        setOnline(true);
        join();
      },
      disconnect: () => setOnline(false),
    };
    getSocket().then((s) => {
      if (!alive) return;
      socket = s;
      Object.entries(h).forEach(([ev, fn]) => s.on(ev, fn));
      setOnline(s.connected);
      if (s.connected) join();
    });
    return () => {
      alive = false;
      if (socket) Object.entries(h).forEach(([ev, fn]) => socket.off(ev, fn));
      voiceRef.current?.leave();
      voiceRef.current = null;
      pendingLeave = { roomId, timer: setTimeout(() => socket?.emit('room:leave', { roomId }), 400) };
    };
  }, [roomId]);

  // keep my profile in sync in the lobby when I change name/avatar
  useEffect(() => {
    if (room?.status === 'lobby' && me.role === 'player') {
      const mine = room.players.find((p) => p.pid === me.pid);
      if (mine && (mine.name !== profile.name || mine.avatar !== profile.avatar)) request('room:join', { roomId, token: sessionToken(), profile: { name: profile.name, avatar: profile.avatar } });
    }
  }, [profile.name, profile.avatar]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (chatOpen || isDesktop) setUnread(0);
  }, [chatOpen, isDesktop, chat.length]);

  // ---------------------------------------------------------------- actions
  const act = useCallback(async (event, data) => {
    const res = await request(event, data);
    if (res.error) toast(`⚠️ ${res.error}`);
    return res;
  }, []);
  const onRoll = useCallback(() => act('game:roll'), [act]);
  const onMove = useCallback((_seat, token) => act('game:move', { token }), [act]);
  const sendChat = useCallback((payload) => act('chat:send', payload), [act]);
  const onReact = useCallback(async (emoji) => (await getSocket()).emit('reaction', { emoji }), []);
  const lobbyActions = useMemo(
    () => ({
      addBot: () => act('room:addBot'),
      kick: (pid) => act('room:kick', { pid }),
      start: () => (sfx.unlock(), act('room:start')),
      saveSettings: (s, gameType) => act('room:settings', { settings: s, gameType }),
    }),
    [act],
  );

  const joinVoice = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return toast('Voice chat is not supported in this browser');
    const [{ VoiceManager }, socket] = await Promise.all([import('../lib/voice.js'), getSocket()]);
    const vm = new VoiceManager(socket, setVoiceState);
    voiceRef.current = vm;
    try {
      await vm.join();
      toast('🎙 Joined voice chat');
    } catch (e) {
      voiceRef.current = null;
      toast(`🎙 ${e.message}`);
    }
  };
  const leaveVoice = () => {
    voiceRef.current?.leave();
    voiceRef.current = null;
  };
  const toggleMute = () => voiceRef.current?.setMuted(!voiceRef.current.muted);

  const leave = () => {
    lastRoom.clear();
    navigate('/');
  };

  // ---------------------------------------------------------------- render
  if (error)
    return (
      <div className="min-h-dvh grid place-items-center p-6">
        <div className="glass rounded-3xl p-8 max-w-sm text-center">
          <div className="text-5xl">🫥</div>
          <h1 className="font-display text-2xl font-semibold mt-3">Can't open room {roomId}</h1>
          <p className="text-muted font-bold mt-2">{error}</p>
          <button className="btn btn-primary w-full mt-5" onClick={() => navigate('/')}>
            Back to home
          </button>
        </div>
      </div>
    );
  if (!room) return <Loader label={online ? `Joining room ${roomId}…` : 'Connecting to the game server…'} />;

  const isHost = room.hostPid === me.pid;
  const voiceMap = {};
  room.voice.forEach((v) => (voiceMap[v.id] = { ...v, ...(liveVoice[v.id] || {}) }));
  const isSpectator = me.role !== 'player';

  const topBar = (
    <header className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3">
      <div className="flex items-center gap-2 min-w-0">
        <button className="icon-btn flex-none" onClick={() => (room.status === 'playing' && !isSpectator ? setConfirmLeave(true) : leave())} aria-label="Leave room">
          <ArrowLeft size={18} />
        </button>
        {!room.isPublic && (
          <button className="chip !py-1.5 !text-sm font-display tracking-wider" onClick={() => copyInvite(room.id, toast)} title="Copy invite link" aria-label={`Room ${room.id}, copy invite link`}>
            {room.id} <Copy size={13} />
          </button>
        )}
        {room.isPublic && <span className="chip !py-1.5">🌐 Public match</span>}
        {isSpectator && (
          <span className="chip !py-1.5">
            <Eye size={13} /> Spectating
          </span>
        )}
        {room.spectators.length > 0 && !isSpectator && (
          <span className="chip !py-1.5 hidden sm:inline-flex" title="Spectators">
            <Eye size={13} /> {room.spectators.length}
          </span>
        )}
        {!online && (
          <span className="chip !py-1.5 text-rose-500">
            <WifiOff size={13} /> Reconnecting…
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <VoiceControls state={voiceState} onJoin={joinVoice} onLeave={leaveVoice} onMute={toggleMute} />
        <button className="icon-btn" onClick={() => settingsStore.set({ sound: !settings.sound })} aria-label={settings.sound ? 'Mute sounds' : 'Unmute sounds'}>
          {settings.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        <button className="icon-btn hidden sm:inline-flex" onClick={() => setShowSettings(true)} aria-label="Settings">
          <Settings size={18} />
        </button>
        <button className="icon-btn lg:hidden" onClick={() => setChatOpen(true)} aria-label="Open chat">
          <MessageCircle size={18} />
          {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-pink-500 text-white text-[11px] font-extrabold grid place-items-center">{unread}</span>}
        </button>
      </div>
    </header>
  );

  const side = isDesktop ? <aside className="w-80 flex-none sticky top-3 h-[calc(100dvh-90px)] max-h-[720px] flex">{<ChatPanel messages={chat} onSend={sendChat} myPid={me.pid} className="flex-1" />}</aside> : null;
  const mobileChat =
    !isDesktop && chatOpen ? (
      <div className="fixed inset-x-0 bottom-0 z-40 h-[62dvh] p-2 slide-up">
        <ChatPanel messages={chat} onSend={sendChat} myPid={me.pid} onClose={() => setChatOpen(false)} className="h-full !rounded-3xl !bg-[var(--surface-strong)]" />
      </div>
    ) : null;

  const modals = (
    <>
      {confirmLeave && (
        <Modal title="Leave the game?" onClose={() => setConfirmLeave(false)}>
          <p className="text-muted font-bold">A bot will take over your seat. You can rejoin from the home screen while the game is running.</p>
          <div className="flex gap-2 mt-5">
            <button className="btn btn-soft flex-1" onClick={() => setConfirmLeave(false)}>
              Stay
            </button>
            <button
              className="btn btn-primary flex-1"
              onClick={() => {
                navigate('/');
              }}
            >
              Leave
            </button>
          </div>
        </Modal>
      )}
      {showSettings && (
        <Suspense fallback={null}>
          <SettingsModal onClose={() => setShowSettings(false)} />
        </Suspense>
      )}
      {mobileChat}
    </>
  );

  if (room.status === 'lobby' || !room.game) {
    return (
      <div className="min-h-dvh flex flex-col">
        {topBar}
        <main className="flex-1 flex flex-col lg:flex-row items-start justify-center gap-4 px-3 sm:px-4 pb-6">
          <Lobby room={room} myPid={me.pid} isHost={isHost} actions={lobbyActions} toast={toast} timeOffset={offset.current} />
          {side}
        </main>
        {modals}
      </div>
    );
  }

  const players = room.seatPids.map((pid) => {
    const p = room.players.find((x) => x.pid === pid);
    return p ? { ...p, isMe: pid === me.pid, isHost: pid === room.hostPid, voiceId: pid } : null;
  });
  const mySeat = room.seatPids.indexOf(me.pid);
  const end = {
    onRematch: isHost ? () => act('room:rematch') : null,
    onLobby: isHost && !room.isPublic ? () => act('room:lobby') : null,
    waiting: !isHost ? 'Waiting for the host to start a rematch…' : null,
    onHome: leave,
  };

  return (
    <>
      <GameView
        key={room.gameNumber}
        gameKey={room.gameNumber}
        game={room.game}
        players={players}
        controlled={mySeat >= 0 ? [mySeat] : []}
        onRoll={onRoll}
        onMove={onMove}
        topBar={topBar}
        side={side}
        voice={voiceMap}
        reactions={reactions}
        onReact={onReact}
        end={end}
        timeOffset={offset.current}
        modeLabel={room.gameType === 'snakes' ? 'Snakes' : room.settings.preset}
        online
      />
      {modals}
    </>
  );
}
