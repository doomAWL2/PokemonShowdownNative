; Pokémon Showdown! installer hooks.
;
; Start Menu shortcut: handled by the template's own page, on by default.
; This file adds one page after installation with:
;   - a desktop shortcut checkbox (off by default)
;   - the starting theme (dark by default)
; The chosen theme is saved to settings.json, where the app reads it at launch.

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Var PSN_OptionsDialog
Var PSN_DesktopCheck
Var PSN_LightRadio

!macro NSIS_HOOK_PREFINISHPAGE
  ; Replace the template's finish-page desktop button with the options page.
  !undef MUI_FINISHPAGE_SHOWREADME
  !undef MUI_FINISHPAGE_SHOWREADME_TEXT
  !undef MUI_FINISHPAGE_SHOWREADME_FUNCTION
  Page custom PSN_OptionsPage PSN_OptionsLeave
!macroend

Function PSN_OptionsPage
  !insertmacro MUI_HEADER_TEXT "Final choices" "Pick a theme and whether to add a desktop shortcut."

  nsDialogs::Create 1018
  Pop $PSN_OptionsDialog
  ${If} $PSN_OptionsDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 12u "Theme"
  Pop $0

  ${NSD_CreateRadioButton} 8u 14u 100% 12u "Dark (recommended)"
  Pop $1
  ${NSD_Check} $1

  ${NSD_CreateRadioButton} 8u 28u 100% 12u "Light"
  Pop $PSN_LightRadio

  ${NSD_CreateCheckbox} 0 52u 100% 12u "Create a desktop shortcut"
  Pop $PSN_DesktopCheck

  nsDialogs::Show
FunctionEnd

Function PSN_OptionsLeave
  ; Desktop shortcut
  ${NSD_GetState} $PSN_DesktopCheck $0
  ${If} $0 == ${BST_CHECKED}
    Call CreateOrUpdateDesktopShortcut
  ${EndIf}

  ; Theme
  StrCpy $2 "dark"
  ${NSD_GetState} $PSN_LightRadio $1
  ${If} $1 == ${BST_CHECKED}
    StrCpy $2 "light"
  ${EndIf}

  CreateDirectory "$APPDATA\com.doomawl2.pokemonshowdownnative"
  FileOpen $3 "$APPDATA\com.doomawl2.pokemonshowdownnative\settings.json" w
  FileWrite $3 "{$\r$\n  $\"theme$\": $\"$2$\"$\r$\n}$\r$\n"
  FileClose $3
FunctionEnd
