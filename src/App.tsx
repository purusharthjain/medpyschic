import { WardHud } from './components/WardHud';
import { TitleScreen } from './components/TitleScreen';
import { LobbyView } from './components/LobbyView';
import { PotSubmissionView } from './components/PotSubmissionView';
import { AnsweringView } from './components/AnsweringView';
import { CheckingView } from './components/CheckingView';
import { RoundSummaryAndGameOver } from './components/RoundSummaryAndGameOver';
import { useMedPsychicSocket } from './hooks/useMedPsychicSocket';

export default function App() {
  const {
    connected,
    roomState,
    errorMessage,
    dismissError,
    sendMessage,
    leaveRoom,
  } = useMedPsychicSocket();

  return (
    <div className="min-h-screen flex flex-col bg-[#0d1b22] text-[#eef6f4]">
      <WardHud
        roomCode={roomState?.roomCode}
        phase={roomState?.phase}
        currentRound={roomState?.currentRound}
        totalRounds={roomState?.config.totalRounds}
        phaseEndsAt={roomState?.phaseEndsAt}
        connected={connected}
        onLeaveRoom={leaveRoom}
      />

      {roomState && roomState.phase !== 'LOBBY' && errorMessage && (
        <div className="mx-auto mt-4 w-full max-w-6xl px-4 sm:px-6">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-2 border-[#ef4444] bg-[#2c1418] px-4 py-3 text-sm text-[#fecaca]"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {!roomState ? (
        <TitleScreen
          connected={connected}
          errorMessage={errorMessage}
          onDismissError={dismissError}
          onCreateRoom={(playerName, avatarId, config) =>
            sendMessage({ type: 'room:create', playerName, avatarId, config })
          }
          onJoinRoom={(roomCode, playerName, avatarId) =>
            sendMessage({ type: 'room:join', roomCode, playerName, avatarId })
          }
        />
      ) : roomState.phase === 'LOBBY' ? (
        <LobbyView
          roomState={roomState}
          errorMessage={errorMessage}
          onUpdateConfig={(config) => sendMessage({ type: 'host:update_config', config })}
          onUploadDeck={(deck) => sendMessage({ type: 'host:upload_deck', deck })}
          onStartGame={() => sendMessage({ type: 'host:start_game' })}
        />
      ) : roomState.phase === 'POT_SUBMISSION' ? (
        <PotSubmissionView
          roomState={roomState}
          onSubmitPotTag={(tagName) =>
            sendMessage({ type: 'player:submit_pot_tag', tagName })
          }
        />
      ) : roomState.phase === 'ANSWERING' ? (
        <AnsweringView
          roomState={roomState}
          onDraftAnswers={(answers) =>
            sendMessage({ type: 'player:draft_answers', answers })
          }
          onSubmitAnswers={(answers) =>
            sendMessage({ type: 'player:submit_answers', answers })
          }
        />
      ) : roomState.phase === 'CHECKING' ? (
        <CheckingView
          roomState={roomState}
          onSubmitGrades={(grades) =>
            sendMessage({ type: 'player:submit_grades', grades })
          }
          onForceAdvanceChecking={() =>
            sendMessage({ type: 'host:force_advance_checking' })
          }
        />
      ) : (
        <RoundSummaryAndGameOver
          roomState={roomState}
          onNextRound={() => sendMessage({ type: 'host:next_round' })}
          onPlayAgain={() => sendMessage({ type: 'host:play_again' })}
        />
      )}
    </div>
  );
}
