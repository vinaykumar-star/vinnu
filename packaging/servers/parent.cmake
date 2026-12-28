# Include only in the top-level project, after server targets exist.
if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR AND NOT VINNU_WATCH_ADDED)
  set(VINNU_WATCH_ADDED ON)
  set(VINNU_WATCH_FILE "${CMAKE_CURRENT_LIST_DIR}/parent.cpp")
  cmake_language(DEFER CALL target_sources ${VINNU_TARGET} PRIVATE "${VINNU_WATCH_FILE}")
endif()
