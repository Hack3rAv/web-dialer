import { useEffect, useRef, useState } from 'react';
import { useWebRTC } from './useWebRTC';
import gsap from 'gsap';
import { Phone, PhoneOff, Mic, MicOff, Disc, Delete, Clock, ArrowLeft, PhoneIncoming, PhoneOutgoing, PhoneMissed } from 'lucide-react';

export default function App() {
  const {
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
  } = useWebRTC();

  const [inputNumber, setInputNumber] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const leftPanelRef = useRef<HTMLDivElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Elegant entrance animation
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.fromTo(containerRef.current, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.8 })
      .fromTo(
        leftPanelRef.current,
        { x: -30, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.6 },
        '-=0.4'
      )
      .fromTo(
        rightPanelRef.current,
        { x: 30, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.6 },
        '-=0.6'
      );
  }, []);

  const handlePadClick = (digit: string) => {
    setInputNumber((prev) => prev + digit);
  };

  const handleBackspace = () => {
    setInputNumber((prev) => prev.slice(0, -1));
  };

  const handleCall = () => {
    if (callStatus === 'In Call' || callStatus === 'Calling...') {
      endCall();
    } else {
      dial(inputNumber);
    }
  };

  const padDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

  const renderHistoryIcon = (direction: string, status: string) => {
    if (status === 'missed') return <PhoneMissed className="w-4 h-4 text-red-500" />;
    if (direction === 'incoming') return <PhoneIncoming className="w-4 h-4 text-emerald-500" />;
    return <PhoneOutgoing className="w-4 h-4 text-blue-500" />;
  };

  const formatTime = (ts: number) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: 'numeric',
      hour12: true
    }).format(new Date(ts));
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 p-6 md:p-12 font-sans">
      <div ref={containerRef} className="material-card w-full max-w-5xl h-[600px] flex flex-col md:flex-row shadow-xl overflow-hidden rounded-3xl bg-white border border-slate-100 relative">
        
        {incomingCall && (
          <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-md z-50 flex items-center justify-center animate-in fade-in duration-300">
            <div className="bg-white rounded-3xl p-10 max-w-sm w-full flex flex-col items-center shadow-2xl text-center">
              <div className="w-20 h-20 bg-blue-100 rounded-full flex items-center justify-center mb-6 animate-bounce">
                <PhoneIncoming className="w-10 h-10 text-blue-600" />
              </div>
              <h2 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-2">Incoming Call</h2>
              <div className="text-3xl font-light text-slate-800 mb-10">
                {incomingCall.userNumber || 'Unknown Caller'}
              </div>
              <div className="flex gap-6 w-full">
                <button
                  onClick={rejectCall}
                  className="flex-1 bg-red-50 hover:bg-red-100 text-red-600 py-4 rounded-full font-bold transition-colors flex items-center justify-center gap-2"
                >
                  <PhoneOff className="w-5 h-5" /> Reject
                </button>
                <button
                  onClick={acceptCall}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-4 rounded-full font-bold transition-colors shadow-lg shadow-emerald-500/30 flex items-center justify-center gap-2"
                >
                  <Phone className="w-5 h-5 fill-current" /> Accept
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Left Panel: Status & Info or History */}
        <div ref={leftPanelRef} className="w-full md:w-80 bg-slate-50/50 border-r border-slate-100 p-8 flex flex-col justify-between relative overflow-hidden">
          
          <div className={`absolute inset-0 p-8 flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] ${showHistory ? '-translate-x-full' : 'translate-x-0'}`}>
            <div className="flex-1">
              <div className="flex justify-between items-start mb-12">
                <div>
                  <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">My Assigned Number</h2>
                  <div className="text-4xl font-light text-slate-800 tracking-tight">
                    {assignedNumber || '...'}
                  </div>
                </div>
                <button 
                  onClick={() => setShowHistory(true)}
                  className="p-2 bg-white rounded-full text-slate-400 hover:text-blue-500 shadow-sm border border-slate-100 transition-colors"
                >
                  <Clock className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Network Status</h3>
                  <div className="flex items-center gap-3">
                    <span className={`relative flex h-3 w-3`}>
                      {connectionStatus === 'Connected' && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      )}
                      <span className={`relative inline-flex rounded-full h-3 w-3 ${connectionStatus === 'Connected' ? 'bg-emerald-500' : 'bg-slate-300'}`}></span>
                    </span>
                    <span className="text-sm font-medium text-slate-700">{connectionStatus}</span>
                  </div>
                </div>
                
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Call Status</h3>
                  <div className="flex items-center gap-3">
                    <span className={`w-2 h-2 rounded-full ${callStatus === 'In Call' ? 'bg-blue-500' : callStatus === 'Calling...' ? 'bg-amber-400' : 'bg-slate-300'}`} />
                    <span className="text-sm font-medium text-slate-700">{callStatus}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-4 mt-auto">
              <button
                onClick={toggleMute}
                className={`flex-1 flex flex-col items-center justify-center py-4 rounded-2xl transition-all border ${
                  isMuted 
                    ? 'bg-red-50 text-red-600 border-red-100 hover:bg-red-100' 
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-sm'
                }`}
              >
                {isMuted ? <MicOff className="w-5 h-5 mb-1" /> : <Mic className="w-5 h-5 mb-1" />}
                <span className="text-xs font-medium">{isMuted ? 'Muted' : 'Mute'}</span>
              </button>
              <button
                onClick={toggleRecording}
                className={`flex-1 flex flex-col items-center justify-center py-4 rounded-2xl transition-all border ${
                  isRecording 
                    ? 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100 animate-pulse' 
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300 shadow-sm'
                }`}
              >
                <Disc className="w-5 h-5 mb-1" />
                <span className="text-xs font-medium">{isRecording ? 'Recording' : 'Record'}</span>
              </button>
            </div>
          </div>

          <div className={`absolute inset-0 p-8 flex flex-col bg-slate-50/50 transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] ${showHistory ? 'translate-x-0' : 'translate-x-full'}`}>
            <div className="flex items-center gap-4 mb-8">
              <button 
                onClick={() => setShowHistory(false)}
                className="p-2 -ml-2 text-slate-400 hover:text-slate-800 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-sm font-bold text-slate-800 uppercase tracking-widest">Call History</h2>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
              {callHistory.length === 0 ? (
                <div className="text-sm text-slate-400 text-center mt-10">No recent calls</div>
              ) : (
                callHistory.map(record => (
                  <div key={record.id} className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-blue-100 transition-colors cursor-pointer" onClick={() => setInputNumber(record.number)}>
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-full ${record.status === 'missed' ? 'bg-red-50' : 'bg-slate-50'}`}>
                        {renderHistoryIcon(record.direction, record.status)}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-slate-800">{record.number}</div>
                        <div className="text-xs text-slate-400">{formatTime(record.timestamp)}</div>
                      </div>
                    </div>
                    {record.duration > 0 && record.status === 'completed' && (
                      <div className="text-xs font-medium text-slate-500">
                        {Math.floor(record.duration / 60)}:{(record.duration % 60).toString().padStart(2, '0')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

        </div>

        {/* Right Panel: Dialer */}
        <div ref={rightPanelRef} className="flex-1 bg-white p-8 md:p-12 flex flex-col items-center justify-center relative">
          
          <div className="w-full max-w-sm mx-auto flex flex-col items-center">
            {/* Input Display */}
            <div className="w-full mb-10 relative">
              <input
                type="text"
                value={inputNumber}
                onChange={(e) => setInputNumber(e.target.value.replace(/[^0-9*#]/g, ''))}
                className="w-full text-center text-5xl font-light text-slate-800 bg-transparent border-b-2 border-slate-100 focus:border-blue-500 focus:outline-none transition-colors py-4 px-10 placeholder:text-slate-200"
                placeholder="Enter number"
                autoFocus
              />
              {inputNumber && (
                <button 
                  onClick={handleBackspace}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-300 hover:text-slate-500 transition-colors"
                >
                  <Delete className="w-6 h-6" />
                </button>
              )}
            </div>

            {/* Numpad */}
            <div className="grid grid-cols-3 gap-x-8 gap-y-6 mb-10">
              {padDigits.map((digit) => (
                <button
                  key={digit}
                  onClick={() => handlePadClick(digit)}
                  className="w-16 h-16 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-700 text-2xl font-light transition-all flex items-center justify-center hover:shadow-sm active:scale-95"
                >
                  {digit}
                </button>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex justify-center w-full">
              <button
                onClick={handleCall}
                disabled={!inputNumber && callStatus === 'Idle'}
                className={`relative flex items-center justify-center w-20 h-20 rounded-full transition-all duration-300 shadow-xl ${
                  callStatus === 'In Call' || callStatus === 'Calling...'
                    ? 'bg-red-500 hover:bg-red-600 shadow-red-500/30 text-white'
                    : inputNumber 
                      ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/30 text-white' 
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                }`}
              >
                {callStatus === 'In Call' || callStatus === 'Calling...' ? (
                  <PhoneOff className="w-8 h-8" />
                ) : (
                  <Phone className="w-8 h-8 fill-current" />
                )}
              </button>
            </div>
          </div>

        </div>
      </div>

      <audio id="remote-audio" autoPlay />
    </div>
  );
}
