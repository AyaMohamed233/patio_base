import React from 'react';
import { useGeminiLive } from './hooks/useGeminiLive';
import { ConnectionState, Service } from './types';
import { SERVICES } from './constants';
import AudioVisualizer from './components/AudioVisualizer';

const App: React.FC = () => {
  const { connect, disconnect, connectionState, error, analyser } = useGeminiLive();

  const handleToggleConnection = () => {
    if (connectionState === ConnectionState.CONNECTED || connectionState === ConnectionState.CONNECTING) {
      disconnect();
    } else {
      connect();
    }
  };

  const isConnected = connectionState === ConnectionState.CONNECTED;
  const isConnecting = connectionState === ConnectionState.CONNECTING;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 font-sans selection:bg-stone-200">
      {/* Header */}
      <header className="fixed top-0 w-full z-50 bg-white/80 backdrop-blur-md border-b border-stone-100 shadow-sm">
        <div className="max-w-4xl mx-auto px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-stone-900 rounded-sm flex items-center justify-center">
               <span className="text-white font-bold text-lg">P</span>
            </div>
            <div>
                <h1 className="text-xl font-bold tracking-tight text-stone-800">Patio Architects</h1>
                <p className="text-xs text-stone-500 font-medium">EST. 2015 | CAIRO</p>
            </div>
          </div>
          <div className="hidden sm:flex gap-4 text-sm font-medium text-stone-600">
            <span>Architecture</span>
            <span>Interior</span>
            <span>Landscape</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="pt-24 pb-12 px-6 max-w-2xl mx-auto flex flex-col items-center">
        
        {/* Intro */}
        <div className="text-center mb-10 space-y-4">
          <h2 className="text-3xl md:text-4xl font-bold text-stone-800 leading-tight">
            تصميم يحاكي<br/>أسلوب حياتك
          </h2>
          <p className="text-stone-600 text-lg max-w-md mx-auto leading-relaxed">
            مساعد باتيو الذكي معاك لحظة بلحظة. ناقش أفكارك، اسأل عن خدماتنا، وابدأ رحلة تصميم مساحتك الخاصة.
          </p>
        </div>

        {/* Voice Interface Card */}
        <div className="w-full bg-white rounded-2xl shadow-xl shadow-stone-200/50 border border-stone-100 overflow-hidden relative">
          
          {/* Status Indicator */}
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-stone-300'}`}></span>
            <span className="text-xs font-semibold text-stone-400 uppercase">
              {isConnected ? 'Live' : isConnecting ? 'Connecting...' : 'Offline'}
            </span>
          </div>

          <div className="p-8 flex flex-col items-center justify-center space-y-8 min-h-[300px]">
            
            {/* Visualizer Area */}
            <div className="w-full flex justify-center">
               {isConnected ? (
                 <AudioVisualizer analyser={analyser} isPlaying={isConnected} />
               ) : (
                 <div className="w-full h-24 rounded-lg bg-stone-50 border border-stone-100 flex items-center justify-center text-stone-400">
                   <span className="text-sm">اضغط "بدء المحادثة" للتحدث مع المساعد</span>
                 </div>
               )}
            </div>

            {/* Error Message */}
            {error && (
              <div className="bg-red-50 text-red-600 px-4 py-2 rounded-md text-sm border border-red-100">
                {error}
              </div>
            )}

            {/* Main Action Button */}
            <button
              onClick={handleToggleConnection}
              disabled={isConnecting}
              className={`
                relative group overflow-hidden rounded-full px-8 py-4 font-bold text-lg transition-all duration-300 shadow-lg transform hover:-translate-y-0.5
                ${isConnected 
                  ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-200' 
                  : 'bg-stone-900 hover:bg-stone-800 text-white shadow-stone-300'
                }
                disabled:opacity-70 disabled:cursor-not-allowed
              `}
            >
              <span className="relative z-10 flex items-center gap-3">
                {isConnected ? (
                   <>
                     <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                     إنهاء المحادثة
                   </>
                ) : isConnecting ? (
                    <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                    جاري الاتصال...
                    </>
                ) : (
                  <>
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" /></svg>
                    بدء المحادثة الصوتية
                  </>
                )}
              </span>
            </button>
            
            <p className="text-xs text-stone-400">
              Powered by Patio Architects AI &bull; Gemini 2.5
            </p>
          </div>
        </div>

        {/* Services Quick View */}
        <div className="mt-16 w-full">
           <div className="flex items-center gap-4 mb-6">
             <div className="h-px flex-1 bg-stone-200"></div>
             <span className="text-stone-400 font-medium uppercase text-sm tracking-wider">خدماتنا</span>
             <div className="h-px flex-1 bg-stone-200"></div>
           </div>

           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
             {SERVICES.map((s: Service, idx) => (
               <div key={idx} className="bg-white p-5 rounded-xl border border-stone-100 hover:border-stone-300 transition-colors shadow-sm">
                 <div className="text-2xl mb-2">{s.icon}</div>
                 <h3 className="font-bold text-stone-800 mb-1">{s.title}</h3>
                 <p className="text-sm text-stone-500">{s.description}</p>
               </div>
             ))}
           </div>
        </div>

      </main>

      {/* Footer */}
      <footer className="bg-stone-900 text-stone-400 py-8 text-center text-sm">
        <div className="max-w-4xl mx-auto px-6">
          <p>© 2025 Patio Architects. All rights reserved.</p>
          <p className="mt-2 text-stone-600">Cairo, Egypt | +20 10 99717791</p>
        </div>
      </footer>
    </div>
  );
};

export default App;