'use client';

import {
  EXAMPLE_FOOD_SAMPLE,
  useSmartFoodInput,
  type SmartFoodTab,
} from './useSmartFoodInput';
import { SmartFoodHeaderTabs } from './SmartFoodHeaderTabs';
import { CameraFoodInputPanel } from './CameraFoodInputPanel';
import { VoiceFoodInputPanel } from './VoiceFoodInputPanel';
import { TextFoodInputPanel } from './TextFoodInputPanel';

export type { SmartFoodTab };

export interface SmartFoodInputViewProps {
  initialTab?: SmartFoodTab;
  onBack: () => void;
  onAnalyze: (rawText: string) => void;
  onAnalyzeImage?: (base64Image: string) => void;
  isAnalyzing: boolean;
  onManualSearch: () => void;
}

export const SmartFoodInputView = ({
  initialTab = 'voice',
  onBack,
  onAnalyze,
  onAnalyzeImage,
  isAnalyzing,
  onManualSearch,
}: SmartFoodInputViewProps) => {
  const {
    activeTab,
    selectTab,
    textInput,
    setTextInput,
    isListening,
    speechTranscript,
    micPermissionDenied,
    isRequestingPermission,
    selectedImagePreview,
    isCompressing,
    cameraCaptureInputRef,
    fileLibraryInputRef,
    recognizedTokens,
    requestMicPermission,
    handleMicToggle,
    handleAnalyzeText,
    handleImageFileChange,
    handleAnalyzeVoiceSample,
    handleSwitchToTextFromMicDenied,
    handleOpenCameraCapture,
    handleOpenFileLibrary,
    handleReanalyzeSelectedImage,
  } = useSmartFoodInput({
    initialTab,
    onAnalyze,
    onAnalyzeImage,
  });

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-surface-container-low dark:bg-background text-on-surface flex flex-col justify-between">
      {/* Hidden file inputs for Camera and Gallery */}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        ref={cameraCaptureInputRef}
        onChange={handleImageFileChange}
        className="hidden"
      />
      <input
        type="file"
        accept="image/*"
        ref={fileLibraryInputRef}
        onChange={handleImageFileChange}
        className="hidden"
      />

      <SmartFoodHeaderTabs
        activeTab={activeTab}
        onSelectTab={selectTab}
        onBack={onBack}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col items-center justify-start max-w-md mx-auto w-full px-4 sm:px-6 pt-5 sm:pt-8 pb-6 text-center overflow-x-hidden">
        {activeTab === 'camera' && (
          <CameraFoodInputPanel
            selectedImagePreview={selectedImagePreview}
            isAnalyzing={isAnalyzing}
            isCompressing={isCompressing}
            onOpenCameraCapture={handleOpenCameraCapture}
            onOpenFileLibrary={handleOpenFileLibrary}
            onReanalyzeImage={handleReanalyzeSelectedImage}
            onManualSearch={onManualSearch}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceFoodInputPanel
            speechTranscript={speechTranscript}
            exampleSample={EXAMPLE_FOOD_SAMPLE}
            recognizedTokens={recognizedTokens}
            isAnalyzing={isAnalyzing}
            micPermissionDenied={micPermissionDenied}
            isRequestingPermission={isRequestingPermission}
            isListening={isListening}
            onAnalyzeVoiceSample={handleAnalyzeVoiceSample}
            onManualSearch={onManualSearch}
            onRequestMicPermission={requestMicPermission}
            onSwitchToText={handleSwitchToTextFromMicDenied}
            onMicToggle={handleMicToggle}
          />
        )}

        {activeTab === 'text' && (
          <TextFoodInputPanel
            textInput={textInput}
            onTextInputChange={setTextInput}
            recognizedTokens={recognizedTokens}
            isAnalyzing={isAnalyzing}
            onSubmit={handleAnalyzeText}
            onManualSearch={onManualSearch}
          />
        )}
      </main>

      {/* Safe bottom spacing */}
      <div className="h-6" />
    </div>
  );
};

export default SmartFoodInputView;
