import { useEffect, useRef, useState, useCallback } from 'react';
import { CallRecord } from './types';

const API_AUTH_URL = 'https://acnos.neopix.in/api/auth';
const WS_URL = 'wss://acnos.neopix.in/ws?keyword=neopix-super-secret-2026';
const HOST_KEYWORD = 'neopix-super-secret-2026';

export function useWebRTC() {
  const [deviceToken, setDeviceToken] = useState<string>('');
  const [assignedNumber, setAssignedNumber] = useState<string>('');
  const [connectionStatus, setConnectionStatus] = useState<string>('Disconnected');
  const [callStatus, _setCallStatus] = useState<string>('Idle');
  const callStatusRef = useRef<string>('Idle');
  
  const setCallStatus = useCallback((status: string) => {
    _setCallStatus(status);
    callStatusRef.current = status;
  }, []);

  const [incomingCall, setIncomingCall] = useState<{ socketId: string, userNumber?: string, offer?: RTCSessionDescriptionInit } | null>(null);

  const [isMuted, setIsMuted] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [callHistory, setCallHistory] = useState<CallRecord[]>(() => {
    try {
      const saved = localStorage.getItem('acnos_call_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  
  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const currentRoomRef = useRef<string | null>(null);
  const remoteSocketIdRef = useRef<string | null>(null);
  const myAssignedNumberRef = useRef<string>('');
  const activeCallRef = useRef<Partial<CallRecord> | null>(null);

  const saveHistory = useCallback((newHistory: CallRecord[]) => {
    setCallHistory(newHistory);
    localStorage.setItem('acnos_call_history', JSON.stringify(newHistory));
  }, []);

  const addCallRecord = useCallback((record: CallRecord) => {
    setCallHistory(prev => {
      const updated = [record, ...prev];
      localStorage.setItem('acnos_call_history', JSON.stringify(updated));
      return updated;
    });
  }, []);

  useEffect(() => {
    // Frictionless Auth
    let token = localStorage.getItem('acnos_device_token');
    if (!token) {
      token = crypto.randomUUID();
      localStorage.setItem('acnos_device_token', token);
    }
    setDeviceToken(token);

    // API Handshake
    fetch(API_AUTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-host-keyword': HOST_KEYWORD,
      },
      body: JSON.stringify({
        uuid: token,
        display_name: 'Web Node',
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data && data.success && data.user && data.user.assigned_number) {
          setAssignedNumber(data.user.assigned_number);
          myAssignedNumberRef.current = data.user.assigned_number;
          connectWebSocket();
        } else if (data && data.assigned_number) {
          setAssignedNumber(data.assigned_number);
          myAssignedNumberRef.current = data.assigned_number;
          connectWebSocket();
        } else {
          console.warn('No assigned_number in response:', data);
          setAssignedNumber('Unknown');
        }
      })
      .catch((err) => {
        console.error('Auth API Error:', err);
        setAssignedNumber('Error');
        setConnectionStatus('Auth Failed');
      });

    let ws: WebSocket | null = null;

    const connectWebSocket = () => {
      // Native WebSocket Engine
      ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnectionStatus('Connected');
        // Join my own room automatically to receive calls
        if (myAssignedNumberRef.current) {
          ws?.send(JSON.stringify({
            type: 'join-room',
            roomId: myAssignedNumberRef.current,
            userNumber: myAssignedNumberRef.current,
            displayName: 'Web Node',
          }));
        }
      };

      ws.onclose = () => {
        setConnectionStatus('Disconnected');
      };

      ws.onerror = (event) => {
        console.warn('WebSocket connection warning (backend may be down):', event);
        setConnectionStatus('Error');
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);
          console.log('WS Message Received:', msg);
          
          switch (msg.type) {
            case 'peer-joined':
              if (msg.socketId) {
                if (callStatusRef.current === 'Calling...') {
                  remoteSocketIdRef.current = msg.socketId;
                  handlePeerJoined();
                } else if (callStatusRef.current === 'Idle') {
                  setIncomingCall({ socketId: msg.socketId, userNumber: msg.userNumber });
                }
              }
              break;
            case 'receive-offer':
              if (msg.fromSocketId) {
                if (callStatusRef.current === 'Idle') {
                  setIncomingCall({ socketId: msg.fromSocketId, userNumber: msg.fromNumber, offer: msg.offer });
                } else {
                  remoteSocketIdRef.current = msg.fromSocketId;
                  await handleReceiveOffer(msg.offer, msg.fromNumber);
                }
              }
              break;
            case 'receive-answer':
              if (msg.fromSocketId) {
                remoteSocketIdRef.current = msg.fromSocketId;
              }
              if (msg.answer) {
                await handleReceiveAnswer(msg.answer);
              }
              break;
            case 'receive-ice-candidate':
              if (msg.candidate) {
                await handleReceiveIceCandidate(msg.candidate);
              }
              break;
            case 'peer-left':
              handlePeerLeft();
              break;
            default:
              break;
          }
        } catch (err) {
          console.error('Error parsing WS message:', err);
        }
      };
    };

    return () => {
      if (ws) {
        ws.close();
      }
      cleanupCall();
    };
  }, []);

  const createPeerConnection = () => {
    if (pcRef.current) {
      pcRef.current.close();
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
      ],
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current && wsRef.current.readyState === WebSocket.OPEN && remoteSocketIdRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'send-ice-candidate',
          toSocketId: remoteSocketIdRef.current,
          candidate: event.candidate,
        }));
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        remoteStreamRef.current = event.streams[0];
        // The audio element logic will handle attaching this stream
        const audioEl = document.getElementById('remote-audio') as HTMLAudioElement;
        if (audioEl) {
          audioEl.srcObject = event.streams[0];
          audioEl.play().catch(e => console.error('Audio play error:', e));
        }
      }
    };

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }

    pcRef.current = pc;
    return pc;
  };

  const getMedia = async () => {
    if (!localStreamRef.current) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        localStreamRef.current = stream;
      } catch (err) {
        console.error('Microphone access denied:', err);
        throw err;
      }
    }
  };

  const dial = async (number: string) => {
    if (!number) return;
    try {
      await getMedia();
      currentRoomRef.current = number;
      setCallStatus('Calling...');
      
      activeCallRef.current = {
        id: crypto.randomUUID(),
        number: number,
        direction: 'outgoing',
        timestamp: Date.now(),
        status: 'missed',
      };
      
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'join-room',
          roomId: number,
          userNumber: myAssignedNumberRef.current,
          displayName: 'Web Node',
        }));
      }
    } catch (e) {
      setCallStatus('Mic Error');
    }
  };

  const endCall = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
       wsRef.current.send(JSON.stringify({
         type: 'peer-left',
         roomId: currentRoomRef.current,
       }));
    }
    cleanupCall();
  };

  const cleanupCall = () => {
    if (activeCallRef.current) {
      const duration = Math.floor((Date.now() - (activeCallRef.current.timestamp || Date.now())) / 1000);
      addCallRecord({
        id: activeCallRef.current.id || crypto.randomUUID(),
        number: activeCallRef.current.number || 'Unknown',
        direction: activeCallRef.current.direction as 'incoming' | 'outgoing' || 'outgoing',
        timestamp: activeCallRef.current.timestamp || Date.now(),
        duration,
        status: activeCallRef.current.status as 'completed' | 'missed' | 'rejected' || 'completed',
      });
      activeCallRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    const audioEl = document.getElementById('remote-audio') as HTMLAudioElement;
    if (audioEl) {
      audioEl.srcObject = null;
    }
    currentRoomRef.current = null;
    remoteSocketIdRef.current = null;
    setCallStatus('Idle');
    if (isRecording) {
      stopRecording();
    }
  };

  const acceptCall = async () => {
    if (!incomingCall) return;
    try {
      await getMedia();
      setCallStatus('In Call');
      remoteSocketIdRef.current = incomingCall.socketId;
      currentRoomRef.current = myAssignedNumberRef.current;
      
      activeCallRef.current = {
        id: crypto.randomUUID(),
        number: incomingCall.userNumber || 'Unknown',
        direction: 'incoming',
        timestamp: Date.now(),
        status: 'completed',
      };

      if (incomingCall.offer) {
        // We received an offer, send an answer
        const pc = createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(incomingCall.offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: 'send-answer',
            toSocketId: incomingCall.socketId,
            answer: pc.localDescription,
          }));
        }
      } else {
        // We received peer-joined, send an offer
        const pc = createPeerConnection();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: 'send-offer',
            toSocketId: incomingCall.socketId,
            fromNumber: myAssignedNumberRef.current,
            offer: pc.localDescription,
          }));
        }
      }
      setIncomingCall(null);
    } catch (err) {
      console.error('Error accepting call:', err);
      setIncomingCall(null);
      setCallStatus('Idle');
    }
  };

  const rejectCall = () => {
    if (incomingCall && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'peer-left',
        roomId: myAssignedNumberRef.current
      }));
    }
    if (incomingCall) {
      addCallRecord({
        id: crypto.randomUUID(),
        number: incomingCall.userNumber || 'Unknown',
        direction: 'incoming',
        timestamp: Date.now(),
        duration: 0,
        status: 'rejected',
      });
    }
    setIncomingCall(null);
  };

  const handlePeerJoined = async () => {
    setCallStatus('In Call');
    if (activeCallRef.current) {
      activeCallRef.current.status = 'completed';
    }
    const pc = createPeerConnection();
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && remoteSocketIdRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'send-offer',
          toSocketId: remoteSocketIdRef.current,
          fromNumber: myAssignedNumberRef.current,
          offer: pc.localDescription,
        }));
      }
    } catch (err) {
      console.error('Error creating offer:', err);
    }
  };

  const handleReceiveOffer = async (offer: RTCSessionDescriptionInit, fromNumber?: string) => {
    setCallStatus('In Call');
    
    activeCallRef.current = {
      id: crypto.randomUUID(),
      number: fromNumber || 'Unknown',
      direction: 'incoming',
      timestamp: Date.now(),
      status: 'completed',
    };

    const pc = createPeerConnection();
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && remoteSocketIdRef.current) {
        wsRef.current.send(JSON.stringify({
          type: 'send-answer',
          toSocketId: remoteSocketIdRef.current,
          answer: pc.localDescription,
        }));
      }
    } catch (err) {
      console.error('Error handling offer:', err);
    }
  };

  const handleReceiveAnswer = async (answer: RTCSessionDescriptionInit) => {
    if (pcRef.current) {
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.error('Error handling answer:', err);
      }
    }
  };

  const handleReceiveIceCandidate = async (candidate: RTCIceCandidateInit) => {
    if (pcRef.current) {
      try {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.error('Error adding ICE candidate:', err);
      }
    }
  };

  const handlePeerLeft = () => {
    cleanupCall();
  };

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      if (audioTracks.length > 0) {
        const enabled = audioTracks[0].enabled;
        audioTracks[0].enabled = !enabled;
        setIsMuted(enabled); // if it was enabled, we just disabled it -> muted is true
      }
    }
  };

  // Local Recording: Record BOTH remote and local? Actually, usually you record the mixed stream, but WebRTC MediaRecorder can just record the local stream or remote stream. Let's create a mixed stream.
  // Wait, the prompt says "capture the active audio stream." Let's create a single MediaStream containing tracks from both local and remote streams, or just the remote stream if we only want to record them, but usually it's a mix.
  // We can use an AudioContext to mix them, or just record the remote stream. Let's mix them if both exist, otherwise record what we have.
  
  const startRecording = () => {
    const streamsToRecord: MediaStreamTrack[] = [];
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(t => streamsToRecord.push(t));
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getAudioTracks().forEach(t => streamsToRecord.push(t));
    }
    
    if (streamsToRecord.length === 0) {
      console.warn('No streams to record');
      return;
    }

    const mixedStream = new MediaStream(streamsToRecord);
    
    try {
      const mediaRecorder = new MediaRecorder(mixedStream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mediaRecorder;
      recordedChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = `call-recording-${new Date().getTime()}.webm`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          document.body.removeChild(a);
          window.URL.revokeObjectURL(url);
        }, 100);
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (e) {
      console.error('MediaRecorder start error:', e);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const toggleRecording = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  return {
    assignedNumber,
    connectionStatus,
    callStatus,
    incomingCall,
    isMuted,
    isRecording,
    callHistory,
    dial,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleRecording,
  };
}
